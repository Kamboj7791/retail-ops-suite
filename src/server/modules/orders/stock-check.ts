import "server-only";
import type { ClientSession, Types } from "mongoose";
import { formatNumber } from "@/lib/format";
import { InventoryModel } from "@/server/db/models/inventory";
import type { OrderItem } from "@/server/db/models/order";
import { scoped, type TenantContext } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";

/** Units free to sell in one warehouse, by product id. */
export async function availableIn(
  context: TenantContext,
  warehouseId: Types.ObjectId,
  productIds: Types.ObjectId[],
  session?: ClientSession,
): Promise<Map<string, number>> {
  const records = await InventoryModel.find(
    scoped(context, { warehouseId, productId: { $in: productIds } }),
    "productId available",
    { session },
  ).lean();
  return new Map(records.map(({ productId, available }) => [productId.toString(), available]));
}

/**
 * Refuses when the warehouse cannot cover every item right now.
 *
 * This only looks. It holds no stock, so two orders for the same last units can both pass.
 * Reserving stock will replace this check with conditional updates.
 */
export async function requireStock(
  context: TenantContext,
  order: { warehouseId: Types.ObjectId; items: OrderItem[] },
  session: ClientSession,
): Promise<void> {
  const productIds = order.items.map(({ productId }) => productId);
  const stock = await availableIn(context, order.warehouseId, productIds, session);
  const short = order.items
    .map(({ productId, sku, name, quantity }) => ({
      productId: productId.toString(),
      sku,
      name,
      quantity,
      available: stock.get(productId.toString()) ?? 0,
    }))
    .filter(({ quantity, available }) => available < quantity);
  if (short.length === 0) return;

  const named = short.slice(0, 3).map(({ name, quantity, available }) => `${name} (needs ${formatNumber(quantity)}, has ${formatNumber(available)})`);
  const more = short.length > 3 ? ` and ${short.length - 3} more` : "";
  throw new AppError("INSUFFICIENT_STOCK", `Not enough stock in this warehouse: ${named.join(", ")}${more}.`, {
    items: short,
  });
}
