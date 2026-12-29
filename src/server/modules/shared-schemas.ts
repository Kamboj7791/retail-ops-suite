import { z } from "zod";

/** SKUs and warehouse codes. Stored in capitals, so "ab-1" and "AB-1" are the same code. */
export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{1,31}$/, "Use 2 to 32 letters, digits, dots, dashes or underscores.");

export const text = (max: number) =>
  z.string().trim().min(1, "This is required.").max(max, `Use at most ${max} characters.`);

export const idSchema = z.string().regex(/^[0-9a-f]{24}$/i, "Not a valid id.");

export const wholeNumber = (max: number) =>
  z
    .int("Enter a whole number.")
    .min(0, "This cannot be negative.")
    .max(max, `This cannot be more than ${max.toLocaleString("en-IN")}.`);

export const searchSchema = z.string().trim().max(80).default("");
export const pageSchema = z.coerce.number().int().min(1).max(100_000).default(1);

export const atLeastOne = (changes: object) => Object.values(changes).some((value) => value !== undefined);
