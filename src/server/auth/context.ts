import "server-only";
import { Types } from "mongoose";
import { redirect } from "next/navigation";
import { cache } from "react";
import { connectToDatabase } from "@/server/db/connection";
import type { TenantContext } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { auth, SESSION_SECONDS } from "./auth";
import { findUserById } from "./identity";
import type { Role } from "./permissions";

/** Who is asking. Every service takes one, and only this file creates them. */
export type RequestContext = TenantContext & {
  userId: Types.ObjectId;
  name: string;
  role: Role;
};

/**
 * Loads the current user from the database, so a deactivated user loses access and a
 * changed role applies on the very next request. Cached for one page render only.
 */
export const getContext = cache(async (): Promise<RequestContext | null> => {
  const session = await auth();
  if (!session || !Types.ObjectId.isValid(session.user.id)) return null;
  if (!(Date.now() - session.signedInAt < SESSION_SECONDS * 1000)) return null;

  await connectToDatabase();
  const user = await findUserById(new Types.ObjectId(session.user.id));
  if (!user?.active || user.sessionVersion !== session.user.sessionVersion) return null;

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
