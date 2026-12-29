import { z } from "zod";
import { atLeastOne, codeSchema, text } from "../shared-schemas";

export const createWarehouseSchema = z.strictObject({
  code: codeSchema,
  name: text(120),
  city: text(80),
  address: text(300),
});

export const updateWarehouseSchema = createWarehouseSchema
  .extend({ active: z.boolean() })
  .partial()
  .refine(atLeastOne, "Nothing to change.");

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
