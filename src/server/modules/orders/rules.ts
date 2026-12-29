import "server-only";
import type { Types } from "mongoose";
import { ORDER_ACTIONS, type OrderAction, type OrderStatus } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { can, type Permission } from "@/server/auth/permissions";

type Rule = {
  from: readonly OrderStatus[];
  to: OrderStatus;
  /** Completes "Only an approved order can be …". */
  done: string;
  permission: Permission;
  needsReason?: true;
};

/** The whole workflow. A change that is not listed here cannot happen. */
export const RULES: Record<OrderAction, Rule> = {
  SUBMIT: { from: ["DRAFT"], to: "SUBMITTED", done: "submitted", permission: "orders:write-own" },
  WITHDRAW: { from: ["SUBMITTED"], to: "DRAFT", done: "withdrawn", permission: "orders:write-own" },
  APPROVE: { from: ["SUBMITTED"], to: "APPROVED", done: "approved", permission: "orders:approve" },
  REJECT: { from: ["SUBMITTED"], to: "REJECTED", done: "rejected", permission: "orders:approve", needsReason: true },
  /** Flags damaged or missing units. The order stays approved until an admin decides. */
  REPORT: { from: ["APPROVED"], to: "APPROVED", done: "reported", permission: "orders:fulfil", needsReason: true },
  PACK: { from: ["APPROVED"], to: "PACKED", done: "packed", permission: "orders:fulfil" },
  DISPATCH: { from: ["PACKED"], to: "DISPATCHED", done: "dispatched", permission: "orders:fulfil" },
  DELIVER: { from: ["DISPATCHED"], to: "DELIVERED", done: "delivered", permission: "orders:fulfil" },
  CANCEL: {
    from: ["DRAFT", "SUBMITTED", "APPROVED", "PACKED"],
    to: "CANCELLED",
    done: "cancelled",
    permission: "orders:write-own",
    needsReason: true,
  },
};

/** While an order has one of these statuses, its stock is reserved. */
export const HOLDS_STOCK: readonly OrderStatus[] = ["APPROVED", "PACKED"];

type Subject = { status: OrderStatus; createdBy: Types.ObjectId };

/** Whether the user may write to this order: their own, or any for an admin. */
export function mayWrite(context: RequestContext, { createdBy }: Pick<Subject, "createdBy">): boolean {
  return (
    can(context.role, "orders:write-any") ||
    (can(context.role, "orders:write-own") && createdBy.equals(context.userId))
  );
}

export function mayPerform(context: RequestContext, action: OrderAction, order: Subject): boolean {
  // Once stock is reserved, giving the order up is the admin's decision.
  if (action === "CANCEL" && HOLDS_STOCK.includes(order.status)) return can(context.role, "orders:approve");
  const { permission } = RULES[action];
  return permission === "orders:write-own" ? mayWrite(context, order) : can(context.role, permission);
}

/** What the user could do right now. The interface shows exactly these buttons. */
export function availableActions(context: RequestContext, order: Subject): OrderAction[] {
  return ORDER_ACTIONS.filter(
    (action) => RULES[action].from.includes(order.status) && mayPerform(context, action, order),
  );
}

export const FULFILMENT: OrderStatus[] = ["APPROVED", "PACKED", "DISPATCHED", "DELIVERED"];

/**
 * Warehouse staff see orders that have been approved. They keep seeing one that is cancelled
 * after that, because its goods may already be in a box.
 */
export const visibleOrders = (context: RequestContext) =>
  can(context.role, "orders:read-all")
    ? {}
    : { $or: [{ status: { $in: FULFILMENT } }, { status: "CANCELLED" as const, "timeline.to": "APPROVED" as const }] };
