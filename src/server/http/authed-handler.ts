import "server-only";
import { type RequestContext, requireContext } from "@/server/auth/context";
import { apiHandler } from "./api-handler";

type RouteArgs<Params> = { params: Promise<Params> };
type AuthedHandler<Params> = (input: {
  request: Request;
  context: RequestContext;
  params: Params;
}) => Promise<Response>;

/** An API route for signed-in users. Services check the permission for each action. */
export function authedHandler<Params = Record<never, string>>(handler: AuthedHandler<Params>) {
  return apiHandler<RouteArgs<Params>>(async (request, { params }) => {
    const context = await requireContext();
    return handler({ request, context, params: await params });
  });
}
