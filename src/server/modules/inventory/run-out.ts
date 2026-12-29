import "server-only";
import type { Types } from "mongoose";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { InventoryModel } from "@/server/db/models/inventory";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped } from "@/server/db/tenant-scope";
import { DAY_MS } from "../days";

/** The pace of the last days decides how long stock lasts. */
export const RUN_OUT_DAYS = 30;

export type RunOut = {
  id: string;
  sku: string;
  name: string;
  available: number;
  /** Average units dispatched per day. */
  perDay: number;
  /** How long available stock lasts at that pace. 0 when there is none left. */
  daysLeft: number;
};

/**
 * Active products that will run out first, in all warehouses together. Reserved stock is
 * already promised, so it does not count. Products that were not dispatched are left out:
 * without a pace there is no forecast.
 */
export async function getRunOut(context: RequestContext, limit: number): Promise<RunOut[]> {
  authorize(context, "stock:read");
  const since = new Date(Date.now() - RUN_OUT_DAYS * DAY_MS);
  const dispatched = await StockMovementModel.aggregate<{ _id: Types.ObjectId; units: number }>([
    { $match: scoped(context, { type: "DISPATCH" as const, createdAt: { $gte: since } }) },
    // A dispatch lowers reserved stock.
    { $group: { _id: "$productId", units: { $sum: { $multiply: ["$reservedChange", -1] } } } },
  ]);

  const productId = { $in: dispatched.map(({ _id }) => _id) };
  const [products, stock] = await Promise.all([
    ProductModel.find(scoped(context, { _id: productId, status: "ACTIVE" as const }), "sku name").lean(),
    InventoryModel.aggregate<{ _id: Types.ObjectId; available: number }>([
      { $match: scoped(context, { productId }) },
      { $group: { _id: "$productId", available: { $sum: "$available" } } },
    ]),
  ]);
  const unitsOf = new Map(dispatched.map(({ _id, units }) => [String(_id), units]));
  const availableOf = new Map(stock.map(({ _id, available }) => [String(_id), available]));

  return products
    .map(({ _id, sku, name }) => {
      const id = String(_id);
      const available = availableOf.get(id) ?? 0;
      const perDay = unitsOf.get(id)! / RUN_OUT_DAYS;
      return { id, sku, name, available, perDay, daysLeft: available / perDay };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft || b.perDay - a.perDay || a.sku.localeCompare(b.sku))
    .slice(0, limit);
}
