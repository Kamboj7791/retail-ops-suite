import "server-only";
import type { ClientSession } from "mongoose";
import { ADJUSTMENTS } from "@/lib/inventory";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { runIdempotent } from "@/server/db/idempotency";
import { InventoryModel } from "@/server/db/models/inventory";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import type { AdjustStockInput } from "./schema";

export type AdjustmentResult = {
  movementId: string;
  previousQuantity: number;
  quantityChange: number;
  newQuantity: number;
};

/**
 * Changes available stock and records who did it and why. Both writes and the request
 * key commit together: there is never a change without a record, or the reverse.
 */
export async function adjustStock(
  context: RequestContext,
  key: string,
  input: AdjustStockInput,
): Promise<AdjustmentResult> {
  authorize(context, "stock:adjust");
  return runIdempotent(context, { key, operation: "adjust-stock", input }, (session) =>
    applyAdjustment(context, input, session),
  );
}

async function applyAdjustment(
  context: RequestContext,
  input: AdjustStockInput,
  session: ClientSession,
): Promise<AdjustmentResult> {
  const productId = parseId(input.productId, "Product");
  const warehouseId = parseId(input.warehouseId, "Warehouse");

  // Ids from the request prove nothing: both must belong to the user's company.
  const product = await ProductModel.findOne(scoped(context, { _id: productId }), "status", { session }).lean();
  if (!product) throw notFound("Product");
  const warehouse = await WarehouseModel.findOne(scoped(context, { _id: warehouseId }), "active", { session }).lean();
  if (!warehouse) throw notFound("Warehouse");
  if (product.status !== "ACTIVE") throw new AppError("CONFLICT", "This product is archived. Restore it first.");
  if (!warehouse.active) throw new AppError("CONFLICT", "This warehouse is inactive. Activate it first.");

  const quantityChange = ADJUSTMENTS[input.type].direction * input.quantity;
  const record = scoped(context, { productId, warehouseId });
  const increasing = quantityChange > 0;
  const updated = await InventoryModel.findOneAndUpdate(
    // The condition is part of the update, so no other request can slip in between.
    increasing ? record : { ...record, available: { $gte: input.quantity } },
    { $inc: { available: quantityChange }, ...(increasing && { $setOnInsert: { reserved: 0 } }) },
    { session, upsert: increasing, returnDocument: "after", setDefaultsOnInsert: false },
  ).lean();

  if (!updated) {
    const current = await InventoryModel.findOne(record, "available", { session }).lean();
    const available = current?.available ?? 0;
    throw new AppError("INSUFFICIENT_STOCK", `Only ${available} available here, so ${input.quantity} cannot be removed.`, {
      available,
    });
  }

  const quantities = {
    previousQuantity: updated.available - quantityChange,
    quantityChange,
    newQuantity: updated.available,
  };
  const reserved = { previousReserved: updated.reserved, reservedChange: 0, newReserved: updated.reserved };
  const [movement] = await StockMovementModel.create(
    [{ ...record, ...quantities, ...reserved, userId: context.userId, type: input.type, reason: input.reason }],
    { session },
  );
  return { movementId: movement!._id.toString(), ...quantities };
}
