import "server-only";
import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from "node:crypto";

type Cost = { N: number; r: number; p: number };

// An OWASP-recommended scrypt setting: about 32 MB of memory per hash.
const COST: Cost = { N: 2 ** 15, r: 8, p: 3 };
const KEY_BYTES = 32;
const SALT_BYTES = 16;

/** Returns `scrypt$N$r$p$salt$hash`, so the cost can be raised for new hashes later. */
export async function hashPassword(password: string, cost = COST): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, cost);
  return ["scrypt", cost.N, cost.r, cost.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) throw new Error("Unrecognised password hash format");

  const expected = Buffer.from(hash, "base64url");
  const actual = await deriveKey(password, Buffer.from(salt, "base64url"), { N: Number(N), r: Number(r), p: Number(p) });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

let decoy: Promise<string> | undefined;

/** Does the same work as a real check, so response time does not reveal unknown emails. */
export async function simulatePasswordCheck(password: string): Promise<false> {
  decoy ??= hashPassword(randomBytes(SALT_BYTES).toString("hex"));
  await verifyPassword(password, await decoy);
  return false;
}

function deriveKey(password: string, salt: Buffer, cost: Cost): Promise<Buffer> {
  // Node's default memory limit is just below what this cost needs.
  const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}
