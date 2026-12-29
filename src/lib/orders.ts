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
