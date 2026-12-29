import mongoose from "mongoose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "@/server/auth/password";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { normalizeError } from "@/server/errors/normalize-error";
import { createCompany, PASSWORD } from "../support/companies";
import { signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

const VARIANTS = ["new.user@shop.example", "New.User@Shop.Example", " NEW.USER@SHOP.EXAMPLE ", "new.user@SHOP.example\t"];
let ours: Awaited<ReturnType<typeof createCompany>>;
let theirs: Awaited<ReturnType<typeof createCompany>>;

beforeAll(async () => {
  await ensureIndexes();
});

beforeEach(async () => {
  await CompanyModel.deleteMany({});
  await UserModel.collection.deleteMany({});
  ours = await createCompany("ours");
  theirs = await createCompany("theirs");
});

const user = (company: typeof ours, email: string) => ({
  companyId: company.id,
  name: "New User",
  email,
  role: "SALES" as const,
  passwordHash: "x",
});
const storedEmails = () =>
  UserModel.collection.distinct("email", { email: { $regex: "shop", $options: "i" } });

describe("email normalisation", () => {
  const writes: [string, (email: string) => Promise<unknown>][] = [
    ["create", (email) => UserModel.create(user(ours, email))],
    ["insertMany", (email) => UserModel.insertMany([user(ours, email)])],
    ["bulkWrite", (email) => UserModel.bulkWrite([{ insertOne: { document: user(ours, email) } }])],
    ["updateOne", (email) => UserModel.updateOne(scoped({ companyId: ours.id }, { _id: ours.sales.userId }), { email })],
    [
      "upsert",
      async (email) => {
        const { companyId, email: address, ...rest } = user(ours, email);
        await UserModel.updateOne(scoped({ companyId }, { email: address }), { $set: rest }, { upsert: true });
      },
    ],
  ];

  it.each(writes)("stores one form through %s", async (_name, write) => {
    await write(VARIANTS[2]!);
    expect(await storedEmails()).toEqual([VARIANTS[0]]);
  });

  it("lets every way of typing the email sign in to the same account", async () => {
    await UserModel.create({ ...user(ours, VARIANTS[1]!), passwordHash: await hashPassword(PASSWORD, { N: 1024, r: 8, p: 1 }) });
    for (const typed of VARIANTS) expect((await signIn(typed, PASSWORD)).cookie).toBeDefined();
  });

  it("counts every way of typing the email towards the same login limit", async () => {
    for (let i = 0; i < 5; i += 1) await signIn(` ${i % 2 ? ours.sales.email : ours.sales.email.toUpperCase()}`, "wrong");
    expect((await signIn(ours.sales.email, PASSWORD)).code).toBe("rate_limited");
  });

  it("refuses to store something that could never sign in", async () => {
    for (const email of ["", "no-at-sign", "ünicode@shop.example", `${"a".repeat(250)}@shop.example`]) {
      await expect(UserModel.create(user(ours, email))).rejects.toThrow(/email/i);
    }
  });
});

describe("email uniqueness", () => {
  it("is a unique database index on the email alone", async () => {
    const index = (await UserModel.collection.indexes()).find(({ name }) => name === "email_1");
    expect(index).toMatchObject({ key: { email: 1 }, unique: true });
    expect(index).not.toHaveProperty("partialFilterExpression");
  });

  it("holds within a company and across both", async () => {
    await UserModel.create(user(ours, VARIANTS[0]!));
    for (const company of [ours, theirs]) {
      const error = await UserModel.create(user(company, VARIANTS[1]!)).catch((thrown: unknown) => thrown);
      expect(normalizeError(error).code).toBe("CONFLICT");
    }
  });

  it("holds when an existing user takes over an email", async () => {
    const change = UserModel.updateOne(scoped({ companyId: theirs.id }, { _id: theirs.sales.userId }), {
      email: ours.sales.email.toUpperCase(),
    });
    await expect(change).rejects.toMatchObject({ code: 11000 });
  });

  it("lets exactly one of 40 simultaneous creations win, across both companies", async () => {
    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.allSettled(
        Array.from({ length: 40 }, (_, i) => UserModel.create(user(i % 2 ? ours : theirs, VARIANTS[i % 4]!))),
      );
      const failures = results.filter((result) => result.status === "rejected");
      expect(failures).toHaveLength(39);
      expect(failures.every(({ reason }) => reason.code === 11000)).toBe(true);
      expect(await UserModel.collection.countDocuments({ email: VARIANTS[0] })).toBe(1);
      await UserModel.collection.deleteMany({ email: VARIANTS[0] });
    }
  });

  it("is enforced by the database itself, not only by the application", async () => {
    const raw = mongoose.connection.collection("users");
    await expect(raw.insertOne({ email: ours.sales.email })).rejects.toMatchObject({ code: 11000 });
  });
});
