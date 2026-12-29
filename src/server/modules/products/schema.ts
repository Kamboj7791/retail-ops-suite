import { z } from "zod";
import { PRODUCT_STATUSES } from "@/lib/inventory";
import { atLeastOne, codeSchema, idSchema, text, wholeNumber } from "../shared-schemas";

const fields = {
  sku: codeSchema,
  name: text(120),
  description: z.string().trim().max(2000, "Use at most 2000 characters."),
  category: text(60),
  pricePaise: wholeNumber(100_000_000_000),
  reorderLevel: wholeNumber(1_000_000),
};

export const createProductSchema = z.strictObject({ ...fields, description: fields.description.default("") });

export const updateProductSchema = z
  .strictObject({ ...fields, status: z.enum(PRODUCT_STATUSES) })
  .partial()
  .refine(atLeastOne, "Nothing to change.");

export const PRODUCT_SORTS = ["name", "sku", "category", "price", "available"] as const;

export const listProductsSchema = z.strictObject({
  q: z.string().trim().max(80).default(""),
  category: z.string().trim().max(60).optional(),
  warehouse: idSchema.optional(),
  status: z.enum([...PRODUCT_STATUSES, "ALL"]).default("ACTIVE"),
  stock: z.enum(["low"]).optional(),
  sort: z.enum(PRODUCT_SORTS).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsSchema>;
