import { z } from "zod";
import { PRODUCT_STATUSES } from "@/lib/inventory";
import { DEFAULT_TAX_BPS, MAX_TAX_BPS } from "@/lib/pricing";
import { atLeastOne, codeSchema, idSchema, pageSchema, searchSchema, text, wholeNumber } from "../shared-schemas";

const fields = {
  sku: codeSchema,
  name: text(120),
  description: z.string().trim().max(2000, "Use at most 2000 characters."),
  category: text(60),
  pricePaise: wholeNumber(100_000_000_000),
  taxRateBps: z.int("Enter a percentage.").min(0).max(MAX_TAX_BPS, "This cannot be more than 100%."),
  reorderLevel: wholeNumber(1_000_000),
};

export const createProductSchema = z.strictObject({
  ...fields,
  description: fields.description.default(""),
  taxRateBps: fields.taxRateBps.default(DEFAULT_TAX_BPS),
});

export const updateProductSchema = z
  .strictObject({ ...fields, status: z.enum(PRODUCT_STATUSES) })
  .partial()
  .refine(atLeastOne, "Nothing to change.");

export const PRODUCT_SORTS = ["name", "sku", "category", "price", "available"] as const;

export const listProductsSchema = z.strictObject({
  q: searchSchema,
  category: z.string().trim().max(60).optional(),
  warehouse: idSchema.optional(),
  status: z.enum([...PRODUCT_STATUSES, "ALL"]).default("ACTIVE"),
  stock: z.enum(["low"]).optional(),
  sort: z.enum(PRODUCT_SORTS).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: pageSchema,
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsSchema>;
