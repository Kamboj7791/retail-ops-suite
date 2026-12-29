import { z } from "zod";

/**
 * The only definition of what an email looks like and when two are the same. Sign-in
 * and the User model both use it, so a stored email always matches a typed one.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const emailSchema = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email("Enter a valid email address.").max(254, "That email address is too long."));
