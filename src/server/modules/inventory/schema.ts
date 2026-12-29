import { z } from "zod";
import { ADJUSTMENT_TYPES } from "@/lib/inventory";
import { idSchema } from "../shared-schemas";

export const adjustStockSchema = z.strictObject({
  productId: idSchema,
  warehouseId: idSchema,
  type: z.enum(ADJUSTMENT_TYPES),
  quantity: z
    .int("Enter a whole number.")
    .min(1, "Enter at least 1.")
    .max(1_000_000, "Adjust at most 10,00,000 units at a time."),
  reason: z.string().trim().min(3, "Say why, in at least 3 characters.").max(200, "Use at most 200 characters."),
});

/** Made by the client once per intended change and repeated on retries. */
export const idempotencyKeySchema = z
  .string({ error: "The Idempotency-Key header is required." })
  .regex(/^[\w-]{16,64}$/, "The Idempotency-Key header needs 16 to 64 letters, digits, dashes or underscores.");

export const listMovementsSchema = z.strictObject({
  product: idSchema.optional(),
  warehouse: idSchema.optional(),
  type: z.enum(ADJUSTMENT_TYPES).optional(),
  /** Continue after this movement: "<time>_<id>", from `next` of the previous page. */
  after: z
    .string()
    .regex(/^\d{1,15}_[0-9a-f]{24}$/, "Not a valid position.")
    .optional(),
});

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type ListMovementsQuery = z.infer<typeof listMovementsSchema>;
