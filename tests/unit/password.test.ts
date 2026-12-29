import * as crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { hashPassword, simulatePasswordCheck, verifyPassword } from "@/server/auth/password";

vi.mock("node:crypto", { spy: true });
// Real hashing cost: several hashes per test, each deliberately slow.
vi.setConfig({ testTimeout: 30_000 });

describe("password hashing", () => {
  it("accepts the right password and rejects others", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("correct horse ", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("never contains the password and salts every hash", async () => {
    const [first, second] = await Promise.all([hashPassword("same"), hashPassword("same")]);
    expect(first).toMatch(/^scrypt\$32768\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
    expect(first).not.toContain("same");
    expect(first).not.toBe(second);
  });

  it("verifies hashes made with an older cost", async () => {
    // scrypt("pw", salt "0123456789abcdef", N=1024, r=8, p=1)
    const salt = Buffer.from("0123456789abcdef");
    const key = crypto.scryptSync("pw", salt, 32, { N: 1024, r: 8, p: 1 });
    const stored = `scrypt$1024$8$1$${salt.toString("base64url")}$${key.toString("base64url")}`;
    expect(await verifyPassword("pw", stored)).toBe(true);
  });

  it("throws on a corrupt record instead of treating it as a wrong password", async () => {
    await expect(verifyPassword("x", "plaintext")).rejects.toThrow("Unrecognised");
  });

  it("does identical work for an unknown user, so timing reveals nothing", async () => {
    const hash = await hashPassword("x");
    await simulatePasswordCheck("creates the decoy");
    vi.mocked(crypto.scrypt).mockClear();

    await verifyPassword("guess", hash);
    await simulatePasswordCheck("guess");
    const [known, unknown] = vi.mocked(crypto.scrypt).mock.calls;
    expect(known?.[3]).toMatchObject({ N: 32768, r: 8, p: 3 });
    expect(unknown?.[3]).toEqual(known?.[3]);
    expect(unknown?.[2]).toBe(known?.[2]);
  });
});
