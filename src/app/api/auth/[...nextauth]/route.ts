import type { NextRequest } from "next/server";
import { handlers } from "@/server/auth/auth";

/**
 * Auth.js signs out by clearing the cookie even when revoking the session fails, which
 * would leave copies of the cookie working. The suite signs out through its own action.
 */
function exceptSignOut(handler: (request: NextRequest) => Promise<Response>) {
  return async (request: NextRequest) =>
    new URL(request.url).pathname.endsWith("/signout") ? new Response(null, { status: 404 }) : handler(request);
}

export const GET = exceptSignOut(handlers.GET);
export const POST = exceptSignOut(handlers.POST);
