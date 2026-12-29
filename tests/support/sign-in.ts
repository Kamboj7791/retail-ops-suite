import { NextRequest } from "next/server";
import { handlers } from "@/server/auth/auth";
import { setRequestHeaders } from "./next-headers";

const ORIGIN = "http://localhost:3000";
const cookiePairs = (response: Response) =>
  response.headers.getSetCookie().map((cookie) => cookie.slice(0, cookie.indexOf(";")));

/** Signs in through the real Auth.js endpoints, as a browser would. */
export async function signIn(email: string, password: string, ip = "203.0.113.1") {
  const csrf = await handlers.GET(new NextRequest(`${ORIGIN}/api/auth/csrf`));
  const { csrfToken } = (await csrf.json()) as { csrfToken: string };
  const response = await handlers.POST(
    new NextRequest(`${ORIGIN}/api/auth/callback/credentials`, {
      method: "POST",
      headers: {
        cookie: cookiePairs(csrf).join("; "),
        "content-type": "application/x-www-form-urlencoded",
        "x-forwarded-for": ip,
      },
      body: new URLSearchParams({ email, password, csrfToken }),
    }),
  );

  const location = new URL(response.headers.get("location") ?? "", ORIGIN);
  const sessionCookie = response.headers.getSetCookie().find((cookie) => cookie.startsWith("authjs.session-token="));
  return {
    cookie: sessionCookie?.slice(0, sessionCookie.indexOf(";")),
    attributes: sessionCookie?.slice(sessionCookie.indexOf(";") + 1).toLowerCase(),
    error: location.searchParams.get("error"),
    code: location.searchParams.get("code"),
  };
}

/** Makes the following requests carry this cookie. */
export function actAs(cookie: string | undefined) {
  // Next.js always provides the first two; Auth.js uses them to pick the cookie name.
  setRequestHeaders({ host: "localhost:3000", "x-forwarded-proto": "http", ...(cookie && { cookie }) });
}
