import "server-only";
import type { Types } from "mongoose";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { TenantContext } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { auth } from "./auth";
import { findUserById } from "./identity";
import type { Role } from "./permissions";
import { endSession, findSession } from "./sessions";

/** Who is asking. Every service takes one, and only this file creates them. */
export type RequestContext = TenantContext & {
  userId: Types.ObjectId;
  name: string;
  role: Role;
};

/**
 * Loads the session and its user from the database, so signing out, deactivation and
 * role changes all apply on the very next request. Cached for one page render only.
 */
export const getContext = cache(async (): Promise<RequestContext | null> => {
  const sessionId = (await auth())?.sessionId;
  const session = sessionId ? await findSession(sessionId) : null;
  if (!session) return null;

  const user = await findUserById(session.userId);
  if (!user?.active || user.sessionVersion !== session.sessionVersion) return null;

  return { userId: user._id, companyId: user.companyId, name: user.name, role: user.role };
});

/** For API routes: fails with 401. */
export async function requireContext(): Promise<RequestContext> {
  const context = await getContext();
  if (!context) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
  return context;
}

/** For pages: goes to the sign-in page. */
export async function requirePageContext(): Promise<RequestContext> {
  return (await getContext()) ?? redirect("/login");
}

/**
 * Ends the current session on the server. Call it before clearing the cookie: if it
 * throws, the user must stay visibly signed in rather than wrongly believe otherwise.
 */
export async function revokeCurrentSession(): Promise<void> {
  const sessionId = (await auth())?.sessionId;
  if (sessionId) await endSession(sessionId);
}
