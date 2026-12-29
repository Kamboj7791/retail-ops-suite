import "server-only";
import { AppError } from "@/server/errors/app-error";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * Stops other websites from sending changes with a signed-in user's cookie. Browsers
 * always send Origin with such requests; clients that omit it are not browsers and
 * do not attach the cookie by themselves.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (SAFE_METHODS.includes(request.method) || origin === null) return;

  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (!URL.canParse(origin) || new URL(origin).host !== host) {
    throw new AppError("FORBIDDEN", "This request came from another site.");
  }
}
