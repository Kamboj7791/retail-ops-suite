import { z } from "zod";
import { ORDER_STATUSES, type OrderAction } from "@/lib/orders";
import { MAX_DISCOUNT_BPS, MAX_ITEMS, MAX_QUANTITY } from "@/lib/pricing";
import { idSchema, pageSchema, searchSchema } from "../shared-schemas";

/** No price, tax or total: a request that contains one is refused as an unknown field. */
export const orderContentSchema = z.strictObject({
  customerId: idSchema,
  warehouseId: idSchema,
  items: z
    .array(
      z.strictObject({
        productId: idSchema,
        quantity: z
          .int("Enter a whole number.")
          .min(1, "Enter at least 1.")
          .max(MAX_QUANTITY, `Order at most ${MAX_QUANTITY.toLocaleString("en-IN")} units of a product.`),
      }),
    )
    .min(1, "Add at least one product.")
    .max(MAX_ITEMS, `An order can have at most ${MAX_ITEMS} products.`),
  discountBps: z
    .int("Enter a percentage.")
    .min(0, "This cannot be negative.")
    .max(MAX_DISCOUNT_BPS, `The discount cannot be more than ${MAX_DISCOUNT_BPS / 100}%.`)
    .default(0),
  notes: z.string().trim().max(1000, "Use at most 1000 characters.").default(""),
});

/** The version the user was looking at. */
const version = z.int().min(1);

export const updateDraftSchema = orderContentSchema.extend({ version });

const reason = z
  .string({ error: "Say why." })
  .trim()
  .min(3, "Say why, in at least 3 characters.")
  .max(300, "Use at most 300 characters.");

const quantities = z
  .array(
    z.strictObject({
      productId: idSchema,
      quantity: z.int("Enter a whole number.").min(1, "Enter at least 1.").max(MAX_QUANTITY, "This is too large."),
    }),
  )
  .max(MAX_ITEMS);

/** Everything an action can bring along. The schemas below say which action takes what. */
export type ActionInput = {
  version: number;
  reason?: string;
  unusable?: z.infer<typeof quantities>;
  items?: z.infer<typeof quantities>;
  carrier?: string;
  reference?: string;
};

const nothing = z.strictObject({ version });

export const ACTION_SCHEMAS: Record<OrderAction, z.ZodType<ActionInput>> = {
  SUBMIT: nothing,
  WITHDRAW: nothing,
  APPROVE: nothing,
  DELIVER: nothing,
  REJECT: z.strictObject({ version, reason }),
  /** `unusable`: reserved units that are damaged or missing, and must not be sold again. */
  CANCEL: z.strictObject({ version, reason, unusable: quantities.optional() }),
  REPORT: z.strictObject({ version, reason, unusable: quantities.min(1, "Say how many units are damaged or missing.") }),
  PACK: z.strictObject({ version, items: quantities.min(1, "Count every product.") }),
  DISPATCH: z.strictObject({
    version,
    carrier: z
      .string({ error: "Say who carries it." })
      .trim()
      .min(2, "Say who carries it.")
      .max(80, "Use at most 80 characters."),
    reference: z.string().trim().max(80, "Use at most 80 characters.").default(""),
  }),
};

export const ORDER_SORTS = ["date", "total"] as const;

/** Whole rupees, as people type them. */
const rupees = z.coerce.number().int("Enter whole rupees.").min(0, "This cannot be negative.").max(1_000_000_000).optional();

export const listOrdersSchema = z.strictObject({
  q: searchSchema,
  status: z.enum(ORDER_STATUSES).optional(),
  customer: idSchema.optional(),
  warehouse: idSchema.optional(),
  /** Smallest and largest order total to show, both included. */
  min: rupees,
  max: rupees,
  sort: z.enum(ORDER_SORTS).default("date"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: pageSchema,
});

export const availabilitySchema = z.strictObject({
  warehouse: idSchema,
  /** Ids separated by commas. */
  products: z.string().transform((ids) => ids.toLowerCase().split(",")).pipe(z.array(idSchema).min(1).max(MAX_ITEMS)),
});

export type OrderContent = z.infer<typeof orderContentSchema>;
export type UpdateDraftInput = z.infer<typeof updateDraftSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersSchema>;
