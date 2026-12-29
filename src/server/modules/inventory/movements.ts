import "server-only";
import { Types } from "mongoose";
import { type MovementType, PAGE_SIZE, SYSTEM_NAME } from "@/lib/inventory";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import type { ListMovementsQuery } from "./schema";

export type MovementSummary = {
  id: string;
  createdAt: string;
  type: MovementType;
  product: { id: string; name: string; sku: string };
  warehouse: { id: string; code: string };
  user: string;
  /** Set when the system reserved stock later: who had approved the order. */
  approvedBy: string | null;
  previousQuantity: number;
  quantityChange: number;
  newQuantity: number;
  previousReserved: number;
  reservedChange: number;
  newReserved: number;
  order: { id: string; number: string } | null;
  reason: string;
};

export type MovementPage = { movements: MovementSummary[]; next: string | null };

/**
 * Newest first. History only grows, so pages continue from a position instead of
 * skipping rows: page 500 is as fast as page 1, and new entries do not shift pages.
 */
export async function listMovements(
  context: RequestContext,
  query: ListMovementsQuery,
  limit = PAGE_SIZE,
): Promise<MovementPage> {
  authorize(context, "stock:read");
  const rows = await StockMovementModel.find(
    scoped(context, {
      ...(query.product && { productId: parseId(query.product, "Product") }),
      ...(query.warehouse && { warehouseId: parseId(query.warehouse, "Warehouse") }),
      ...(query.type && { type: query.type }),
      ...(query.after && olderThan(query.after)),
    }),
  )
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const page = rows.slice(0, limit);
  const [products, warehouses, users] = await Promise.all([
    ProductModel.find(scoped(context, { _id: { $in: page.map((row) => row.productId) } }), "name sku").lean(),
    WarehouseModel.find(scoped(context, { _id: { $in: page.map((row) => row.warehouseId) } }), "code").lean(),
    UserModel.find(scoped(context, { _id: { $in: page.flatMap((row) => row.userId ?? row.approvedBy ?? []) } }), "name").lean(),
  ]);
  const byId = <Row extends { _id: Types.ObjectId }>(list: Row[]) => new Map(list.map((row) => [String(row._id), row]));
  const [productById, warehouseById, userById] = [byId(products), byId(warehouses), byId(users)];

  const nameOf = (userId: Types.ObjectId) => userById.get(String(userId))?.name ?? "Former user";

  const last = page.at(-1);
  return {
    movements: page.map((row) => {
      const product = productById.get(String(row.productId));
      return {
        id: String(row._id),
        createdAt: row.createdAt.toISOString(),
        type: row.type,
        product: { id: String(row.productId), name: product?.name ?? "Unknown product", sku: product?.sku ?? "" },
        warehouse: { id: String(row.warehouseId), code: warehouseById.get(String(row.warehouseId))?.code ?? "" },
        user: row.userId ? nameOf(row.userId) : SYSTEM_NAME,
        approvedBy: row.approvedBy ? nameOf(row.approvedBy) : null,
        previousQuantity: row.previousQuantity,
        quantityChange: row.quantityChange,
        newQuantity: row.newQuantity,
        previousReserved: row.previousReserved ?? 0,
        reservedChange: row.reservedChange ?? 0,
        newReserved: row.newReserved ?? 0,
        order: row.orderId ? { id: String(row.orderId), number: row.orderNumber ?? "" } : null,
        reason: row.reason,
      };
    }),
    next: rows.length > limit && last ? `${last.createdAt.getTime()}_${last._id}` : null,
  };
}

function olderThan(position: string) {
  const [time, id] = position.split("_");
  const createdAt = new Date(Number(time));
  return {
    createdAt: { $lte: createdAt },
    $or: [{ createdAt: { $lt: createdAt } }, { _id: { $lt: new Types.ObjectId(id) } }],
  };
}
