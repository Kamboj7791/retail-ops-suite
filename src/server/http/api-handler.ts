import "server-only";
import { normalizeError } from "@/server/errors/normalize-error";
import { assertSameOrigin } from "./same-origin";

type RouteHandler<Context> = (request: Request, context: Context) => Promise<Response>;

/**
 * Wraps every API route. Success bodies are the handler's own; failures always
 * have the shape `{ error: { code, message, details?, requestId } }`.
 */
export function apiHandler<Context = unknown>(handler: RouteHandler<Context>): RouteHandler<Context> {
  return async (request, context) => {
    const requestId = crypto.randomUUID();
    let response: Response;

    try {
      assertSameOrigin(request);
      response = await handler(request, context);
    } catch (thrown) {
      const error = normalizeError(thrown);
      if (error.status >= 500) {
        console.error({ requestId, method: request.method, path: new URL(request.url).pathname, error: thrown });
      }
      response = Response.json(
        { error: { code: error.code, message: error.message, details: error.details, requestId } },
        { status: error.status },
      );
    }

    response.headers.set("x-request-id", requestId);
    if (!response.headers.has("cache-control")) response.headers.set("cache-control", "no-store");
    return response;
  };
}
