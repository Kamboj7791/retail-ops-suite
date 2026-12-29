import { execFile } from "node:child_process";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as list } from "@/app/api/v1/users/route";
import { PATCH as update } from "@/app/api/v1/users/[id]/route";
import type { RequestContext } from "@/server/auth/context";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { updateUser } from "@/server/modules/users/service";
import { createCompany, PASSWORD } from "../support/companies";
import { actAs, signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

type Company = Awaited<ReturnType<typeof createCompany>>;
let ours: Company;
let theirs: Company;

beforeAll(async () => {
  await ensureIndexes();
});

beforeEach(async () => {
  await CompanyModel.deleteMany({});
  await UserModel.collection.deleteMany({});
  ours = await createCompany("ours");
  theirs = await createCompany("theirs");
});

const as = async (user: { email: string }) => actAs((await signIn(user.email, PASSWORD)).cookie);
const url = "http://localhost:3000/api/v1/users";
const listUsers = async () => {
  const response = await list(new Request(url), { params: Promise.resolve({}) });
  return { status: response.status, body: await response.json() };
};
const patch = async (id: string, body: unknown) => {
  const request = new Request(`${url}/${id}`, { method: "PATCH", body: JSON.stringify(body) });
  const response = await update(request, { params: Promise.resolve({ id }) });
  return { status: response.status, body: await response.json() };
};
const stored = (user: RequestContext) => UserModel.findOne(scoped(user, { _id: user.userId })).lean();

describe("roles", () => {
  it("lets only admins list and change users", async () => {
    for (const user of [ours.sales, ours.warehouse]) {
      await as(user);
      expect((await listUsers()).status).toBe(403);
      expect((await patch(ours.admin.userId.toString(), { role: "SALES" })).status).toBe(403);
      // Nobody can promote themselves.
      expect((await patch(user.userId.toString(), { role: "ADMIN" })).status).toBe(403);
    }
    await as(ours.admin);
    expect((await listUsers()).status).toBe(200);
  });

  it("requires signing in", async () => {
    actAs(undefined);
    expect((await listUsers()).status).toBe(401);
    expect((await patch(ours.sales.userId.toString(), { active: false })).status).toBe(401);
  });
});

describe("company separation", () => {
  beforeEach(() => as(ours.admin));

  it("lists only the admin's own company and never a password hash", async () => {
    const { body } = await listUsers();
    expect(body.users.map((user: { email: string }) => user.email).sort()).toEqual(
      [ours.admin.email, ours.sales.email, ours.warehouse.email].sort(),
    );
    expect(JSON.stringify(body)).not.toMatch(/scrypt|passwordHash|theirs/);
  });

  it("answers exactly the same for another company's user and one that does not exist", async () => {
    const foreign = await patch(theirs.sales.userId.toString(), { active: false });
    const missing = await patch("0123456789abcdef01234567", { active: false });
    const malformed = await patch("not-an-id", { active: false });
    for (const { status, body } of [foreign, missing, malformed]) {
      expect(status).toBe(404);
      expect({ ...body.error, requestId: "" }).toEqual({ code: "NOT_FOUND", message: "User not found.", requestId: "" });
    }
    expect((await stored(theirs.sales))?.active).toBe(true);
  });

  it("refuses a companyId in the request", async () => {
    const attempt = await patch(ours.sales.userId.toString(), { role: "ADMIN", companyId: theirs.id.toString() });
    expect(attempt.status).toBe(400);
    expect((await stored(ours.sales))?.role).toBe("SALES");
  });
});

describe("changing users", () => {
  it("applies a role change to the user's open session", async () => {
    const session = (await signIn(ours.sales.email, PASSWORD)).cookie;
    await as(ours.admin);
    expect(await patch(ours.sales.userId.toString(), { role: "ADMIN" })).toMatchObject({
      status: 200,
      body: { user: { role: "ADMIN" } },
    });
    actAs(session);
    expect((await listUsers()).status).toBe(200);
  });

  it("ends sessions on deactivation, and reactivating does not revive them", async () => {
    const session = (await signIn(ours.sales.email, PASSWORD)).cookie;
    await as(ours.admin);
    const id = ours.sales.userId.toString();
    expect((await patch(id, { active: false })).status).toBe(200);
    actAs(session);
    expect((await listUsers()).status).toBe(401);
    await as(ours.admin);
    expect((await patch(id, { active: true })).status).toBe(200);
    actAs(session);
    expect((await listUsers()).status).toBe(401);
    await as(ours.sales);
    expect((await listUsers()).status).toBe(403);
  });

  it("does not let admins change themselves", async () => {
    await as(ours.admin);
    expect((await patch(ours.admin.userId.toString(), { active: false })).status).toBe(409);
  });

  it("rejects invalid changes", async () => {
    await as(ours.admin);
    for (const body of [{}, { role: "OWNER" }, { active: "no" }, { passwordHash: "x" }]) {
      expect((await patch(ours.sales.userId.toString(), body)).status).toBe(400);
    }
  });

  it("keeps an admin when two admins remove each other at the same moment", async () => {
    await UserModel.updateOne(scoped(ours.admin, { _id: ours.sales.userId }), { role: "ADMIN" });
    const second: RequestContext = { ...ours.sales, role: "ADMIN" };
    for (let round = 0; round < 5; round += 1) {
      await UserModel.updateMany(scoped(ours.admin, { _id: { $in: [ours.admin.userId, second.userId] } }), {
        role: "ADMIN",
      });
      const results = await Promise.allSettled([
        updateUser(ours.admin, second.userId.toString(), { role: "SALES" }),
        updateUser(second, ours.admin.userId.toString(), { role: "SALES" }),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(await UserModel.countDocuments(scoped(ours.admin, { role: "ADMIN" as const }))).toBe(1);
    }
  });
});

describe("database rules", () => {
  it("keeps emails unique across companies, whatever their case", async () => {
    const duplicate = UserModel.create({
      companyId: theirs.id,
      name: "Copy",
      email: ours.sales.email.toUpperCase(),
      role: "SALES",
      passwordHash: "x",
    });
    await expect(duplicate).rejects.toMatchObject({ code: 11000 });
  });

  it("creates the documented indexes", async () => {
    const keys = async (name: string) =>
      (await mongoose.connection.collection(name).indexes()).map(({ key, unique, expireAfterSeconds }) =>
        [JSON.stringify(key), unique && "unique", expireAfterSeconds === 0 && "ttl"].filter(Boolean).join(" "),
      );
    expect(await keys("users")).toEqual(['{"_id":1}', '{"email":1} unique', '{"companyId":1,"name":1}']);
    expect(await keys("companies")).toEqual(['{"_id":1}', '{"slug":1} unique']);
    expect(await keys("loginattempts")).toEqual(['{"_id":1}', '{"expiresAt":1} ttl']);
  });
});

describe("seed command", () => {
  // Runs the real script: plain Node resolves modules differently from Vitest.
  const seed = (password: string) =>
    promisify(execFile)(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "scripts/seed/index.ts"],
      { env: { ...process.env, SEED_PASSWORD: password } },
    );

  it("creates two companies with one user per role, and can be repeated", async () => {
    await CompanyModel.deleteMany({});
    await UserModel.collection.deleteMany({});
    await seed("a-demo-password");
    const { stdout } = await seed("a-new-demo-password");
    expect(stdout).not.toContain("a-new-demo-password");

    const companies = await CompanyModel.find().lean();
    expect(companies).toHaveLength(2);
    for (const { _id } of companies) {
      expect((await UserModel.distinct("role", scoped({ companyId: _id }))).sort()).toEqual(["ADMIN", "SALES", "WAREHOUSE"]);
      expect(await UserModel.countDocuments(scoped({ companyId: _id }))).toBe(3);
    }
    expect((await signIn("sales@kaveri.example", "a-demo-password", "ip-a")).cookie).toBeUndefined();
    expect((await signIn("sales@kaveri.example", "a-new-demo-password", "ip-b")).cookie).toBeDefined();
  }, 60_000);

  it("refuses to run without a password", async () => {
    await expect(seed("")).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Set SEED_PASSWORD") });
  });
});
