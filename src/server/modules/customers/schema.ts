import { z } from "zod";
import { CUSTOMER_STATUSES } from "@/lib/customers";
import { emailSchema } from "@/server/auth/email";
import { atLeastOne, codeSchema, pageSchema, searchSchema, text } from "../shared-schemas";

/** Accepts "+91 98765 43210", "098765 43210" and "98765-43210"; stores "+919876543210". */
const phoneSchema = z
  .string()
  .transform((phone) => phone.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^(?:\+91|0)?\d{10}$/, "Enter a 10-digit Indian phone number."))
  .transform((phone) => `+91${phone.slice(-10)}`);

const addressSchema = z.strictObject({
  line1: text(120),
  line2: z.string().trim().max(120, "Use at most 120 characters.").default(""),
  city: text(80),
  state: text(80),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code."),
});

export const createCustomerSchema = z.strictObject({
  code: codeSchema,
  name: text(120),
  email: emailSchema,
  phone: phoneSchema,
  billingAddress: addressSchema,
  shippingAddress: addressSchema,
});

export const updateCustomerSchema = createCustomerSchema
  .extend({ status: z.enum(CUSTOMER_STATUSES) })
  .partial()
  .refine(atLeastOne, "Nothing to change.");

export const CUSTOMER_SORTS = ["name", "code", "city", "created"] as const;

export const listCustomersSchema = z.strictObject({
  q: searchSchema,
  status: z.enum([...CUSTOMER_STATUSES, "ALL"]).default("ACTIVE"),
  sort: z.enum(CUSTOMER_SORTS).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: pageSchema,
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type ListCustomersQuery = z.infer<typeof listCustomersSchema>;
