import "server-only";
import { type ClientSession, Types } from "mongoose";
import { type OrderAction, type ProductQuantity, STATUS_LABELS } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { runIdempotent } from "@/server/db/idempotency";
import { type Order, OrderModel } from "@/server/db/models/order";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { customerFields, requireCurrentProducts, requireCustomer, requireWarehouse } from "./content";
import { type OrderChange, staleVersion } from "./drafts";
import { HOLDS_STOCK, mayPerform, RULES } from "./rules";
import type { ActionInput } from "./schema";
import { dispatchStock, hasReservation, releaseStock, reserveStock } from "./stock";

type StoredOrder = Order & { _id: Types.ObjectId };

/**
 * Moves an order along the workflow, changes the stock that goes with it and records both,
 * in one transaction. The status and version are part of the update's filter, so of two
 * simultaneous changes only one wins, and stock changes once.
 */
export async function changeStatus(
  context: RequestContext,
  id: string,
  action: OrderAction,
  key: string,
  input: ActionInput,
): Promise<OrderChange> {
  const { version, reason } = input;
  const rule = RULES[action];
  authorize(context, rule.permission);
  if (rule.needsReason && !reason) throw invalid("reason", "Say why.");
  const filter = scoped(context, { _id: parseId(id, "Order") });

  return runIdempotent(context, { key, operation: action, input: [id, input] }, async (session) => {
    const order = await OrderModel.findOne(filter, null, { session }).lean();
    if (!order) throw notFound("Order");
    if (!mayPerform(context, action, order)) {
      throw new AppError("FORBIDDEN", refusal(order));
    }
    if (!rule.from.includes(order.status)) {
      const needed = rule.from.map((status) => STATUS_LABELS[status].toLowerCase()).join(" or ");
      throw new AppError(
        "CONFLICT",
        `This order is ${STATUS_LABELS[order.status].toLowerCase()}. Only a ${needed} order can be ${rule.done}.`,
      );
    }
    if (order.version !== version) throw staleVersion();

    const fields = await checkChange(context, action, order, input, session);
    const step = { action, from: order.status, to: rule.to, userId: context.userId, at: new Date(), reason: reason ?? "" };
    const { modifiedCount } = await OrderModel.updateOne(
      { ...filter, status: order.status, version },
      { $set: { ...fields, status: rule.to }, $inc: { version: 1 }, $push: { timeline: step } },
      { session, runValidators: true },
    );
    if (modifiedCount !== 1) throw staleVersion();
    await changeStock(context, action, order, input, session);
    return { id, number: order.number, version: version + 1 };
  });
}

/** Checks that belong to one action, and the fields it sets besides the status. */
async function checkChange(
  context: RequestContext,
  action: OrderAction,
  order: StoredOrder,
  input: ActionInput,
  session: ClientSession,
): Promise<Partial<Order>> {
  switch (action) {
    case "SUBMIT": {
      // From here on the order keeps its own copy of the customer and the prices.
      const customer = await requireCustomer(context, order.customerId, session);
      await requireWarehouse(context, order.warehouseId, session);
      await requireCurrentProducts(context, order, session);
      return customerFields(order.number, customer);
    }
    case "APPROVE":
      await requireWarehouse(context, order.warehouseId, session);
      return {};
    case "REPORT":
      return { problemItems: toStored(unusableUnits(order, input.unusable)) };
    case "PACK":
      if (!(await hasReservation(context, order._id, session))) {
        throw new AppError("CONFLICT", "This order was approved before stock was reserved, so none is held for it.");
      }
      return { packedItems: toStored(countedUnits(order, input.items)) };
    case "DISPATCH":
      return { shipment: { carrier: input.carrier ?? "", reference: input.reference ?? "" } };
    default:
      return {};
  }
}

/** What each action does to stock. Actions that are not here do not touch it. */
async function changeStock(
  context: RequestContext,
  action: OrderAction,
  order: StoredOrder,
  { reason = "", unusable }: ActionInput,
  session: ClientSession,
): Promise<void> {
  if (action === "APPROVE") await reserveStock(context, order, "Order approved", session);
  if (action === "DISPATCH") await dispatchStock(context, order, "Order dispatched", session);
  if (action !== "CANCEL") return;

  if (HOLDS_STOCK.includes(order.status) && (await hasReservation(context, order._id, session))) {
    if (order.status === "APPROVED" && order.problemItems && !unusable) {
      throw invalid("unusable", "Damaged or missing units were reported. Say how many cannot be sold again.");
    }
    await releaseStock(context, order, unusableUnits(order, unusable), reason, session);
  } else if (unusable?.length) {
    throw invalid("unusable", "This order holds no stock.");
  }
}

/** Damaged or missing units by product id. Never more than the order holds. */
function unusableUnits(order: Order, given: ProductQuantity[] = []): Map<string, number> {
  const units = byProduct(order, given, "unusable");
  for (const { productId, name, quantity } of order.items) {
    if ((units.get(productId.toString()) ?? 0) > quantity) {
      throw invalid("unusable", `This order only holds ${quantity} of ${name}.`);
    }
  }
  return units;
}

/** What was packed. An order leaves complete or not at all, so every count must be exact. */
function countedUnits(order: Order, given: ProductQuantity[] = []): Map<string, number> {
  const units = byProduct(order, given, "items");
  const wrong = order.items.flatMap(({ productId, name, quantity }) => {
    const counted = units.get(productId.toString()) ?? 0;
    return counted === quantity ? [] : [`${name} (ordered ${quantity}, counted ${counted})`];
  });
  if (wrong.length > 0) throw invalid("items", `The count does not match the order: ${wrong.join(", ")}.`);
  return units;
}

function byProduct(order: Order, given: ProductQuantity[], path: string): Map<string, number> {
  const units = new Map(given.map(({ productId, quantity }) => [productId.toLowerCase(), quantity]));
  if (units.size !== given.length) throw invalid(path, "Name each product once.");
  for (const id of units.keys()) {
    if (!order.items.some(({ productId }) => productId.toString() === id)) {
      throw invalid(path, "One of these products is not on the order.");
    }
  }
  return units;
}

const toStored = (units: Map<string, number>) =>
  [...units].map(([id, quantity]) => ({ productId: new Types.ObjectId(id), quantity }));

const refusal = ({ status }: Order) =>
  HOLDS_STOCK.includes(status)
    ? "Only an admin can cancel an order that has been approved."
    : "Only the person who created this order can do this.";

const invalid = (path: string, message: string) =>
  new AppError("VALIDATION_FAILED", message, { fields: [{ path, message }] });
