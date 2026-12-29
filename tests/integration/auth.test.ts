import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { GET as getMe } from "@/app/api/v1/me/route";
import { SESSION_SECONDS } from "@/server/auth/auth";
import { authenticate } from "@/server/auth/authenticate";
import { registerLoginAttempt } from "@/server/auth/login-limiter";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CompanyModel } from "@/server/db/models/company";
import { LoginAttemptModel } from "@/server/db/models/login-attempt";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { createCompany, PASSWORD } from "../support/companies";
import { actAs, signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

let company: Awaited<ReturnType<typeof createCompany>>;

beforeAll(async () => {
  await ensureIndexes();
});

beforeEach(async () => {
  await LoginAttemptModel.deleteMany({});
  await CompanyModel.deleteMany({});
  await UserModel.collection.deleteMany({});
  company = await createCompany("acme");
  actAs(undefined);
});

const me = async () => {
  const response = await getMe(new Request("http://localhost:3000/api/v1/me"), { params: Promise.resolve({}) });
  return { status: response.status, body: await response.json() };
};
const setUser = (userId: unknown, update: object) =>
  UserModel.updateOne(scoped({ companyId: company.id }, { _id: userId }), update);

describe("signing in", () => {
  it("starts a session with a protected cookie", async () => {
    const { cookie, attributes } = await signIn(company.sales.email, PASSWORD);
    expect(attributes).toMatch(/httponly/);
    expect(attributes).toMatch(/samesite=lax/);
    actAs(cookie);
    expect(await me()).toMatchObject({ status: 200, body: { role: "SALES", company: "Company acme" } });
  });

  it("ignores case and spaces around the email", async () => {
    expect((await signIn(` ${company.sales.email.toUpperCase()} `, PASSWORD)).cookie).toBeDefined();
  });

  it("answers the same for a wrong password, an unknown email and a deactivated account", async () => {
    await setUser(company.warehouse.userId, { active: false });
    const answers = [
      await signIn(company.sales.email, "wrong"),
      await signIn("nobody@acme.example", PASSWORD),
      await signIn(company.warehouse.email, PASSWORD),
    ];
    for (const answer of answers) {
      expect(answer).toEqual({ cookie: undefined, attributes: undefined, error: "CredentialsSignin", code: "credentials" });
    }
  });

  it("does not treat operators as credentials", async () => {
    expect(await authenticate({ email: { $ne: null }, password: { $ne: null } }, "ip")).toEqual({ outcome: "invalid" });
  });
});

describe("login rate limit", () => {
  const attempt = (email: string, password: string, ip: string) =>
    authenticate({ email, password }, ip).then(({ outcome }) => outcome);

  it("blocks an address after 5 failures on an account, even with the right password", async () => {
    for (let i = 0; i < 5; i += 1) expect(await attempt(company.sales.email, "wrong", "ip-1")).toBe("invalid");
    expect(await attempt(company.sales.email, PASSWORD, "ip-1")).toBe("rate-limited");
    expect((await signIn(company.sales.email, PASSWORD, "ip-1")).code).toBe("rate_limited");
  });

  it("does not lock the real user out from another address, however long the attack", async () => {
    for (let i = 0; i < 70; i += 1) await attempt(company.sales.email, "wrong", "attacker");
    expect(await attempt(company.sales.email, PASSWORD, "home")).toBe("success");
  });

  it("treats unknown emails the same way, so the limit reveals nothing", async () => {
    for (let i = 0; i < 5; i += 1) await attempt("nobody@acme.example", "wrong", "ip-1");
    expect(await attempt("nobody@acme.example", "wrong", "ip-1")).toBe("rate-limited");
  });

  it("cannot be outrun by guessing in parallel", async () => {
    const outcomes = await Promise.all(
      Array.from({ length: 20 }, () => attempt(company.sales.email, "wrong", "ip-1")),
    );
    expect(outcomes.filter((outcome) => outcome === "invalid")).toHaveLength(5);
  });

  it("limits one address trying many accounts", async () => {
    const allowed: boolean[] = [];
    for (let i = 0; i < 31; i += 1) allowed.push(await registerLoginAttempt(`user${i}@acme.example`, "ip-1"));
    expect(allowed.slice(0, 30).every(Boolean)).toBe(true);
    expect(allowed[30]).toBe(false);
  });

  it("does not count successful sign-ins", async () => {
    for (let i = 0; i < 8; i += 1) expect(await attempt(company.sales.email, PASSWORD, "ip-1")).toBe("success");
  });

  it("starts again when the window has ended, before the database has cleaned up", async () => {
    for (let i = 0; i < 6; i += 1) await attempt(company.sales.email, "wrong", "ip-1");
    await LoginAttemptModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect(await attempt(company.sales.email, PASSWORD, "ip-1")).toBe("success");
  });

  it("stores no email or address", async () => {
    await attempt(company.sales.email, "wrong", "198.51.100.7");
    expect(JSON.stringify(await LoginAttemptModel.find().lean())).not.toMatch(/acme|198\.51/);
  });
});

describe("existing sessions", () => {
  let cookie: string | undefined;

  beforeEach(async () => {
    ({ cookie } = await signIn(company.sales.email, PASSWORD));
    actAs(cookie);
    expect((await me()).status).toBe(200);
  });

  it("end at once when the user is deactivated, and stay ended after reactivation", async () => {
    await setUser(company.sales.userId, { $set: { active: false } });
    expect((await me()).status).toBe(401);
    await setUser(company.sales.userId, { $set: { active: true }, $inc: { sessionVersion: 1 } });
    expect((await me()).status).toBe(401);
  });

  it("use the new role on the very next request", async () => {
    await setUser(company.sales.userId, { role: "WAREHOUSE" });
    const { body } = await me();
    expect(body.role).toBe("WAREHOUSE");
    expect(body.permissions).toContain("orders:fulfil");
    expect(body.permissions).not.toContain("metrics:revenue");
  });

  it("end when the user is deleted", async () => {
    await UserModel.deleteOne(scoped({ companyId: company.id }, { _id: company.sales.userId }));
    expect((await me()).status).toBe(401);
  });

  it("end 12 hours after signing in", async () => {
    const token = (hoursAgo: number) =>
      encode({
        secret: process.env.AUTH_SECRET!,
        salt: "authjs.session-token",
        maxAge: SESSION_SECONDS,
        token: { sub: company.sales.userId.toString(), sessionVersion: 0, signedInAt: Date.now() - hoursAgo * 3_600_000 },
      });
    actAs(`authjs.session-token=${await token(11.9)}`);
    expect((await me()).status).toBe(200);
    actAs(`authjs.session-token=${await token(12.1)}`);
    expect((await me()).status).toBe(401);
  });

  it("are refused when missing, altered or made with another secret", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const forged = await encode({
      secret: "another-secret-that-is-long-enough-too",
      salt: "authjs.session-token",
      token: { sub: company.admin.userId.toString(), sessionVersion: 0, signedInAt: Date.now() },
    });
    for (const bad of [undefined, `${cookie}x`, `authjs.session-token=${forged}`, "authjs.session-token=junk"]) {
      actAs(bad);
      expect((await me()).status).toBe(401);
    }
    log.mockRestore();
  });
});
