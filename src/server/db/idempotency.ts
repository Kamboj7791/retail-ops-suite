import "server-only";
import { createHash } from "node:crypto";
import { type ClientSession, mongo } from "mongoose";
import type { RequestContext } from "@/server/auth/context";
import { AppError } from "@/server/errors/app-error";
import { IdempotencyKeyModel } from "./models/idempotency-key";
import { scoped } from "./tenant-scope";
import { withTransaction } from "./transaction";

type IdempotentRequest = { key: string; operation: string; input: unknown };

/**
 * Runs `work` in a transaction at most once per key. Repeating the request returns the
 * first answer; reusing the key for something else is refused. The key commits together
 * with the work, so after a failure the same key can be tried again.
 */
export async function runIdempotent<T>(
  context: RequestContext,
  { key, operation, input }: IdempotentRequest,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const claim = scoped(context, { userId: context.userId, key });
  const requestHash = createHash("sha256").update(JSON.stringify([operation, input])).digest("hex");

  const attempt = () =>
    withTransaction(async (session) => {
      const earlier = await IdempotencyKeyModel.findOne(claim, null, { session }).lean();
      if (earlier) {
        if (earlier.requestHash !== requestHash) {
          throw new AppError("IDEMPOTENCY_KEY_REUSED", "This request key was already used for a different change.");
        }
        return earlier.response as T;
      }

      // Claimed before the work, so that simultaneous repeats collide here.
      await IdempotencyKeyModel.create([{ ...claim, requestHash }], { session });
      const response = await work(session);
      await IdempotencyKeyModel.updateOne(claim, { $set: { response } }, { session });
      return response;
    });

  try {
    return await attempt();
  } catch (error) {
    // The other request committed between our look-up and our claim: read its answer.
    if (isKeyCollision(error)) return attempt();
    throw error;
  }
}

function isKeyCollision(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === 11000 && "key" in (error.keyPattern ?? {});
}
