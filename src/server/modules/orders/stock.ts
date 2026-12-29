import "server-only";
import type { ClientSession, Types } from "mongoose";
import { formatNumber } from "@/lib/format";
import type { OrderMovementType } from "@/lib/inventory";
import { InventoryModel } from "@/server/db/models/inventory";
import type { Order } from "@/server/db/models/order";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped, type TenantContext } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";

/**
 * Every change an order makes to stock. All functions here that write must run inside the
 * transaction that also changes the order, so that both are saved or neither is.
 *
 * Reserve:  available - quantity, reserved + quantity
 * Release:  available + quantity, reserved - quantity
 * Dispatch:                       reserved - quantity   (the goods leave the building)
 */

/** Who makes the change. The system has no user id, and names who approved the order instead. */
type Actor = TenantContext & { userId: Types.ObjectId | null; approvedBy?: Types.ObjectId };
type StockOrder = Pick<Order, "number" | "warehouseId" | "items"> & { _id: Types.ObjectId };
type Balance = { available: number; reserved: number };
/** One entry in the stock history. */
type Step = { type: OrderMovementType; productId: Types.ObjectId; available: number; reserved: number };

/** Holds the stock of every item, or refuses and holds nothing. */
export async function reserveStock(actor: Actor, order: StockOrder, reason: string, session: ClientSession) {
  const balances = await readBalances(actor, order, session);
  requireAvailable(order, balances);
  const steps = order.items.map(({ productId, quantity }): Step => ({
    type: "RESERVE", productId, available: -quantity, reserved: quantity,
  }));
  await applySteps(actor, order, balances, steps, reason, session);
}

/**
 * Gives the reserved stock back. Units in `unusable` leave the reservation without becoming
 * available, all in one update: no other order can be promised a damaged unit in between.
 */
export async function releaseStock(
  actor: Actor,
  order: StockOrder,
  unusable: Map<string, number>,
  reason: string,
  session: ClientSession,
) {
  const steps = order.items.flatMap(({ productId, quantity }): Step[] => {
    const lost = unusable.get(productId.toString()) ?? 0;
    const good = quantity - lost;
    return [
      ...(good > 0 ? [{ type: "RELEASE" as const, productId, available: good, reserved: -good }] : []),
      ...(lost > 0 ? [{ type: "WRITE_OFF" as const, productId, available: 0, reserved: -lost }] : []),
    ];
  });
  await applySteps(actor, order, await readBalances(actor, order, session), steps, reason, session);
}

/** Takes the goods out of stock. Available stock already went down when they were reserved. */
export async function dispatchStock(actor: Actor, order: StockOrder, reason: string, session: ClientSession) {
  const steps = order.items.map(({ productId, quantity }): Step => ({
    type: "DISPATCH", productId, available: 0, reserved: -quantity,
  }));
  await applySteps(actor, order, await readBalances(actor, order, session), steps, reason, session);
}

/** The stock history is the proof. Orders approved before reservations existed have none. */
export async function hasReservation(context: TenantContext, orderId: Types.ObjectId, session?: ClientSession) {
  const found = await StockMovementModel.exists(scoped(context, { orderId, type: "RESERVE" as const })).session(session ?? null);
  return found !== null;
}

/** Units free to sell in one warehouse, by product id. */
export async function availableIn(
  context: TenantContext,
  warehouseId: Types.ObjectId,
  productIds: Types.ObjectId[],
): Promise<Map<string, number>> {
  const records = await InventoryModel.find(
    scoped(context, { warehouseId, productId: { $in: productIds } }),
    "productId available",
  ).lean();
  return new Map(records.map(({ productId, available }) => [productId.toString(), available]));
}

async function readBalances(context: TenantContext, { warehouseId, items }: StockOrder, session: ClientSession) {
  const records = await InventoryModel.find(
    scoped(context, { warehouseId, productId: { $in: items.map(({ productId }) => productId) } }),
    "productId available reserved",
    { session },
  ).lean();
  return new Map<string, Balance>(
    records.map(({ productId, available, reserved }) => [productId.toString(), { available, reserved }]),
  );
}

function requireAvailable({ items }: StockOrder, balances: Map<string, Balance>) {
  const short = items
    .map(({ productId, sku, name, quantity }) => ({
      productId: productId.toString(),
      sku,
      name,
      quantity,
      available: balances.get(productId.toString())?.available ?? 0,
    }))
    .filter(({ quantity, available }) => available < quantity);
  if (short.length === 0) return;

  const named = short
    .slice(0, 3)
    .map(({ name, quantity, available }) => `${name} (needs ${formatNumber(quantity)}, has ${formatNumber(available)})`);
  const more = short.length > 3 ? ` and ${short.length - 3} more` : "";
  throw new AppError("INSUFFICIENT_STOCK", `Not enough stock in this warehouse: ${named.join(", ")}${more}.`, {
    items: short,
  });
}

/**
 * Writes the new balances and one history entry per step.
 *
 * The balances were read in this transaction. If another request changes one of them before
 * we commit, MongoDB refuses our write and the driver runs the whole transaction again with
 * fresh numbers. The condition in each update holds even without that protection.
 */
async function applySteps(
  actor: Actor,
  { _id: orderId, number: orderNumber, warehouseId }: StockOrder,
  balances: Map<string, Balance>,
  steps: Step[],
  reason: string,
  session: ClientSession,
) {
  const changes = new Map<string, Balance & { productId: Types.ObjectId }>();
  const movements = steps.map(({ type, productId, available, reserved }) => {
    const id = productId.toString();
    const before = balances.get(id) ?? { available: 0, reserved: 0 };
    const after = { available: before.available + available, reserved: before.reserved + reserved };
    if (after.available < 0 || after.reserved < 0) throw outOfStep(orderNumber);
    balances.set(id, after);

    const change = changes.get(id) ?? { productId, available: 0, reserved: 0 };
    changes.set(id, { productId, available: change.available + available, reserved: change.reserved + reserved });
    return {
      ...scoped(actor, { productId, warehouseId, orderId }),
      orderNumber,
      userId: actor.userId,
      ...(actor.approvedBy && { approvedBy: actor.approvedBy }),
      type,
      previousQuantity: before.available,
      quantityChange: available,
      newQuantity: after.available,
      previousReserved: before.reserved,
      reservedChange: reserved,
      newReserved: after.reserved,
      reason,
    };
  });

  const { modifiedCount } = await InventoryModel.bulkWrite(
    [...changes.values()].map(({ productId, available, reserved }) => ({
      updateOne: {
        filter: scoped(actor, {
          productId,
          warehouseId,
          available: { $gte: Math.max(0, -available) },
          reserved: { $gte: Math.max(0, -reserved) },
        }),
        update: { $inc: { available, reserved } },
      },
    })),
    { session },
  );
  if (modifiedCount !== changes.size) throw outOfStep(orderNumber);
  await StockMovementModel.insertMany(movements, { session });
}

/** Cannot happen through the application. Better to stop than to make the numbers worse. */
const outOfStep = (number: string) =>
  new AppError("CONFLICT", `The stock held for ${number} does not match the order. Nothing was changed.`);
