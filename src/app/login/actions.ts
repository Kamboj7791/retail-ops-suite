"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { RateLimitedSignIn, signIn } from "@/server/auth/auth";
import { credentialsSchema } from "@/server/auth/authenticate";

export type LoginState = {
  email: string;
  message?: string;
  fields?: { email?: string[]; password?: string[] };
};

export async function login(_previous: LoginState, form: FormData): Promise<LoginState> {
  const input = { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") };
  const credentials = credentialsSchema.safeParse(input);
  if (!credentials.success) {
    return { email: input.email, fields: z.flattenError(credentials.error).fieldErrors };
  }

  try {
    await signIn("credentials", { ...credentials.data, redirect: false });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return { email: input.email, message: messageFor(error) };
  }
  redirect("/app");
}

function messageFor(error: AuthError): string {
  if (error instanceof RateLimitedSignIn) return "Too many attempts. Wait 15 minutes, then try again.";
  if (error instanceof CredentialsSignin) return "That email and password do not match an active account.";
  return "Sign-in is unavailable right now. Your details were not checked; please try again shortly.";
}
