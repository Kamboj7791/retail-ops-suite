import "server-only";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { onDuplicate } from "@/server/db/duplicate-key";
import { InventoryModel } from "@/server/db/models/inventory";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { AppError } from "@/server/errors/app-error";
import type { CreateWarehouseInput, UpdateWarehouseInput } from "./schema";

export type WarehouseSummary = {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  active: boolean;
  /** Products with any stock here. */
  products: number;
  available: number;
  reserved: number;
};

export async function listWarehouses(context: RequestContext): Promise<WarehouseSummary[]> {
  authorize(context, "stock:read");
  const [warehouses, totals] = await Promise.all([
    WarehouseModel.find(scoped(context)).sort({ code: 1 }).lean(),
    InventoryModel.aggregate<{ _id: unknown; products: number; available: number; reserved: number }>([
      { $match: scoped(context) },
      {
        $group: {
          _id: "$warehouseId",
          products: { $sum: { $cond: [{ $gt: [{ $add: ["$available", "$reserved"] }, 0] }, 1, 0] } },
          available: { $sum: "$available" },
          reserved: { $sum: "$reserved" },
        },
      },
    ]),
  ]);

  return warehouses.map(({ _id, code, name, city, address, active }) => {
    const total = totals.find((row) => _id.equals(String(row._id)));
    return {
      id: _id.toString(),
      code,
      name,
      city,
      address,
      active,
      products: total?.products ?? 0,
      available: total?.available ?? 0,
      reserved: total?.reserved ?? 0,
    };
  });
}

export async function createWarehouse(context: RequestContext, input: CreateWarehouseInput): Promise<{ id: string }> {
  authorize(context, "warehouses:manage");
  const warehouse = await new WarehouseModel({ ...input, companyId: context.companyId })
    .save()
    .catch(onDuplicate(`Another warehouse already uses the code ${input.code}.`));
  return { id: warehouse._id.toString() };
}

export async function updateWarehouse(
  context: RequestContext,
  id: string,
  changes: UpdateWarehouseInput,
): Promise<{ id: string }> {
  authorize(context, "warehouses:manage");
  const warehouseId = parseId(id, "Warehouse");

  await withTransaction(async (session) => {
    const updated = await WarehouseModel.updateOne(
      scoped(context, { _id: warehouseId }),
      { $set: changes },
      { session, runValidators: true },
    );
    if (updated.matchedCount === 0) throw notFound("Warehouse");

    if (changes.active === false) {
      const holdsStock = await InventoryModel.exists(
        scoped(context, { warehouseId, $or: [{ available: { $gt: 0 } }, { reserved: { $gt: 0 } }] }),
      ).session(session);
      if (holdsStock) {
        throw new AppError("CONFLICT", "This warehouse still holds stock. Bring it to zero before deactivating it.");
      }
    }
  }).catch(onDuplicate(`Another warehouse already uses the code ${changes.code}.`));

  return { id };
}
