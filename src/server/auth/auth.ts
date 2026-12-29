import "server-only";
import NextAuth, { CredentialsSignin } from "next-auth";
import type {} from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import { authenticate } from "./authenticate";
import { SESSION_SECONDS } from "./sessions";

declare module "next-auth" {
  interface User {
    sessionId: string;
  }
  interface Session {
    sessionId?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    sessionId?: string;
  }
}

export class RateLimitedSignIn extends CredentialsSignin {
  override code = "rate_limited";
}

/**
 * The cookie carries a session id and nothing more. `getContext` turns it into a user,
 * role and company by reading the database on every request.
 *
 * Auth.js encrypts the cookie and makes it HttpOnly and SameSite=Lax. On HTTPS it also
 * sets Secure and the `__Secure-` name prefix.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: SESSION_SECONDS },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(credentials, request) {
        const result = await authenticate(credentials, clientIp(request.headers));
        if (result.outcome === "rate-limited") throw new RateLimitedSignIn();
        return result.outcome === "success" ? { sessionId: result.sessionId } : null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      return user ? { sessionId: user.sessionId } : token;
    },
    session({ session, token }) {
      return { expires: session.expires, sessionId: token.sessionId };
    },
  },
  logger: {
    error(error) {
      // A wrong password is not a server error.
      if (!(error instanceof CredentialsSignin)) console.error(error);
    },
  },
});

/** Vercel overwrites this header, so a client cannot forge it there. */
function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
