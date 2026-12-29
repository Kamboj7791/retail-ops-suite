import "server-only";
import { z } from "zod";
import { connectToDatabase } from "@/server/db/connection";
import { findUserByEmail } from "./identity";
import { clearLoginAttempts, registerLoginAttempt } from "./login-limiter";
import { simulatePasswordCheck, verifyPassword } from "./password";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254)),
  password: z.string().min(1, "Enter your password.").max(128, "Passwords have at most 128 characters."),
});

export type AuthenticationResult =
  | { outcome: "success"; user: { id: string; sessionVersion: number } }
  | { outcome: "invalid" }
  | { outcome: "rate-limited" };

/**
 * Checks an email and password. An unknown email, a wrong password and a deactivated
 * account all give "invalid" after the same work, so callers cannot tell them apart.
 */
export async function authenticate(input: unknown, ip: string): Promise<AuthenticationResult> {
  const credentials = credentialsSchema.safeParse(input);
  if (!credentials.success) return { outcome: "invalid" };
  const { email, password } = credentials.data;

  await connectToDatabase();
  if (!(await registerLoginAttempt(email, ip))) return { outcome: "rate-limited" };

  const user = await findUserByEmail(email);
  const matches = user ? await verifyPassword(password, user.passwordHash) : await simulatePasswordCheck(password);
  if (!user || !matches || !user.active) return { outcome: "invalid" };

  await clearLoginAttempts(email, ip);
  return { outcome: "success", user: { id: user._id.toString(), sessionVersion: user.sessionVersion } };
}
