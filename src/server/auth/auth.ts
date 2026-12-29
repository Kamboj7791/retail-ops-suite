import "server-only";
import NextAuth, { CredentialsSignin } from "next-auth";
import type {} from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import { authenticate } from "./authenticate";

/** A session ends this long after signing in, however active it is. */
export const SESSION_SECONDS = 12 * 60 * 60;

declare module "next-auth" {
  interface User {
    sessionVersion: number;
  }
  interface Session {
    user: { id: string; sessionVersion: number };
    signedInAt: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    sessionVersion: number;
    signedInAt: number;
  }
}

export class RateLimitedSignIn extends CredentialsSignin {
  override code = "rate_limited";
}

/**
 * The session says who signed in and nothing more. Role and company are left out on
 * purpose: `getContext` reads them from the database on every request.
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
        return result.outcome === "success" ? result.user : null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (!user) return token;
      return { sub: user.id, sessionVersion: user.sessionVersion, signedInAt: Date.now() };
    },
    session({ session, token }) {
      return {
        expires: session.expires,
        user: { id: token.sub ?? "", sessionVersion: token.sessionVersion },
        signedInAt: token.signedInAt,
      };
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
