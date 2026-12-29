/** Inventory vocabulary shared by the server and the interface. */

export const PRODUCT_STATUSES = ["ACTIVE", "ARCHIVED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const ADJUSTMENT_TYPES = ["RECEIPT", "RETURN", "COUNT_SURPLUS", "DAMAGE", "COUNT_SHORTAGE"] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

/** The type decides whether stock goes up or down, so a sign can never contradict it. */
export const ADJUSTMENTS: Record<AdjustmentType, { label: string; direction: 1 | -1 }> = {
  RECEIPT: { label: "Goods received", direction: 1 },
  RETURN: { label: "Customer return", direction: 1 },
  COUNT_SURPLUS: { label: "Stock count: found extra", direction: 1 },
  DAMAGE: { label: "Damaged", direction: -1 },
  COUNT_SHORTAGE: { label: "Stock count: missing", direction: -1 },
};

/** Changes that orders make to stock. People cannot choose these. */
export const ORDER_MOVEMENTS = {
  RESERVE: "Reserved for an order",
  RELEASE: "Reservation released",
  WRITE_OFF: "Reserved units damaged or missing",
  DISPATCH: "Dispatched",
} as const;
export type OrderMovementType = keyof typeof ORDER_MOVEMENTS;

export const ORDER_MOVEMENT_TYPES = Object.keys(ORDER_MOVEMENTS) as OrderMovementType[];
export const MOVEMENT_TYPES = [...ADJUSTMENT_TYPES, ...ORDER_MOVEMENT_TYPES];
export type MovementType = AdjustmentType | OrderMovementType;

export const movementLabel = (type: MovementType): string =>
  type in ORDER_MOVEMENTS ? ORDER_MOVEMENTS[type as OrderMovementType] : ADJUSTMENTS[type as AdjustmentType].label;

export type StockStatus = "OK" | "LOW" | "OUT";

export function stockStatus(available: number, reorderLevel: number): StockStatus {
  if (available <= 0) return "OUT";
  return available <= reorderLevel ? "LOW" : "OK";
}

export const PAGE_SIZE = 25;

/** Shown in histories where no person made the change. */
export const SYSTEM_NAME = "System";
