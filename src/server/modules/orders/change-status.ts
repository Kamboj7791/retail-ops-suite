import "server-only";
import type { ClientSession } from "mongoose";
import { type OrderAction, STATUS_LABELS } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { runIdempotent } from "@/server/db/idempotency";
import { type Order, OrderModel } from "@/server/db/models/order";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { customerFields, requireCurrentProducts, requireCustomer, requireWarehouse } from "./content";
import { type OrderChange, staleVersion } from "./drafts";
import { mayPerform, RULES } from "./rules";
import type { ChangeStatusInput } from "./schema";
import { requireStock } from "./stock-check";

/**
 * Moves an order along the workflow and records it, in one transaction. The status and
 * version are part of the update's filter, so of two simultaneous changes only one wins.
 */
export async function changeStatus(
  context: RequestContext,
  id: string,
  action: OrderAction,
  key: string,
  { version, reason }: ChangeStatusInput,
): Promise<OrderChange> {
  const rule = RULES[action];
  authorize(context, rule.permission);
  if (rule.needsReason && !reason) throw invalidReason("Say why.");
  if (!rule.needsReason && reason) throw invalidReason("This change does not take a reason.");
  const filter = scoped(context, { _id: parseId(id, "Order") });

  return runIdempotent(context, { key, operation: action, input: [id, version, reason] }, async (session) => {
    const order = await OrderModel.findOne(filter, null, { session }).lean();
    if (!order) throw notFound("Order");
    if (!mayPerform(context, action, order)) {
      throw new AppError("FORBIDDEN", "Only the person who created this order can do this.");
    }
    if (!rule.from.includes(order.status)) {
      const needed = rule.from.map((status) => STATUS_LABELS[status].toLowerCase()).join(" or ");
      throw new AppError(
        "CONFLICT",
        `This order is ${STATUS_LABELS[order.status].toLowerCase()}. This is only possible while it is ${needed}.`,
      );
    }
    if (order.version !== version) throw staleVersion();

    const extra = await beforeChange(context, action, order, session);
    const step = { action, from: order.status, to: rule.to, userId: context.userId, at: new Date(), reason: reason ?? "" };
    const { modifiedCount } = await OrderModel.updateOne(
      { ...filter, status: order.status, version },
      { $set: { ...extra, status: rule.to }, $inc: { version: 1 }, $push: { timeline: step } },
      { session, runValidators: true },
    );
    if (modifiedCount !== 1) throw staleVersion();
    return { id, number: order.number, version: version + 1 };
  });
}

/** Checks that belong to one action, and the fields it sets besides the status. */
async function beforeChange(context: RequestContext, action: OrderAction, order: Order, session: ClientSession) {
  if (action === "SUBMIT") {
    // From here on the order keeps its own copy of the customer and the prices.
    const customer = await requireCustomer(context, order.customerId, session);
    await requireWarehouse(context, order.warehouseId, session);
    await requireCurrentProducts(context, order, session);
    return customerFields(order.number, customer);
  }
  if (action === "APPROVE") {
    await requireWarehouse(context, order.warehouseId, session);
    await requireStock(context, order, session);
  }
  return {};
}

const invalidReason = (message: string) =>
  new AppError("VALIDATION_FAILED", message, { fields: [{ path: "reason", message }] });
