import "server-only";
import type { Types } from "mongoose";
import { ORDER_ACTIONS, type OrderAction, type OrderStatus } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { can, type Permission } from "@/server/auth/permissions";

type Rule = { from: readonly OrderStatus[]; to: OrderStatus; done: string; permission: Permission; needsReason?: true };

/** The whole workflow. A change that is not listed here cannot happen. */
export const RULES: Record<OrderAction, Rule> = {
  SUBMIT: { from: ["DRAFT"], to: "SUBMITTED", done: "submitted", permission: "orders:write-own" },
  WITHDRAW: { from: ["SUBMITTED"], to: "DRAFT", done: "withdrawn", permission: "orders:write-own" },
  CANCEL: { from: ["DRAFT", "SUBMITTED"], to: "CANCELLED", done: "cancelled", permission: "orders:write-own", needsReason: true },
  APPROVE: { from: ["SUBMITTED"], to: "APPROVED", done: "approved", permission: "orders:approve" },
  REJECT: { from: ["SUBMITTED"], to: "REJECTED", done: "rejected", permission: "orders:approve", needsReason: true },
};

type Subject = { status: OrderStatus; createdBy: Types.ObjectId };

/** Whether the user may write to this order: their own, or any for an admin. */
export function mayWrite(context: RequestContext, { createdBy }: Pick<Subject, "createdBy">): boolean {
  return (
    can(context.role, "orders:write-any") ||
    (can(context.role, "orders:write-own") && createdBy.equals(context.userId))
  );
}

export function mayPerform(context: RequestContext, action: OrderAction, order: Pick<Subject, "createdBy">): boolean {
  const { permission } = RULES[action];
  return permission === "orders:write-own" ? mayWrite(context, order) : can(context.role, permission);
}

/** What the user could do right now. The interface shows exactly these buttons. */
export function availableActions(context: RequestContext, order: Subject): OrderAction[] {
  return ORDER_ACTIONS.filter(
    (action) => RULES[action].from.includes(order.status) && mayPerform(context, action, order),
  );
}

const FULFILMENT: OrderStatus[] = ["APPROVED", "PACKED", "DISPATCHED", "DELIVERED"];

/** Warehouse staff only see orders that have been approved. */
export const visibleOrders = (context: RequestContext): { status?: { $in: OrderStatus[] } } =>
  can(context.role, "orders:read-all") ? {} : { status: { $in: FULFILMENT } };
