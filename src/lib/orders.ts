/** Order vocabulary shared by the server and the interface. */

export const ORDER_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "PACKED",
  "DISPATCHED",
  "DELIVERED",
  "REJECTED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  PACKED: "Packed",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

/** The path of an order that goes well. */
export const ORDER_PATH = ["DRAFT", "SUBMITTED", "APPROVED", "PACKED", "DISPATCHED", "DELIVERED"] as const;

export const ORDER_ACTIONS = [
  "SUBMIT", "WITHDRAW", "CANCEL", "APPROVE", "REJECT", "REPORT", "PACK", "DISPATCH", "DELIVER",
] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

/** Units of one product: packed, damaged or missing. */
export type ProductQuantity = { productId: string; quantity: number };

/**
 * When an order last entered a status: it can be withdrawn and submitted again. Entries that
 * leave the status as it was, such as a report or a late reservation, do not count.
 */
export const reachedAt = (timeline: { from: OrderStatus | null; to: OrderStatus; at: string }[], status: OrderStatus) =>
  timeline.findLast(({ from, to }) => to === status && from !== to)?.at;

/** The periods, in days, that sales can be shown for. */
export const SALES_PERIODS = [7, 30, 90] as const;
