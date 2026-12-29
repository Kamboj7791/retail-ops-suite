import "server-only";
import { createHash } from "node:crypto";
import { LoginAttemptModel } from "./models/login-attempt";

/**
 * Counts one more event under this id and returns the count of the current window. The
 * window starts with its first event. Counting and reading are one atomic step, so events
 * at the same moment cannot all see the count from before.
 */
export async function countInWindow(id: string, windowMs: number): Promise<number> {
  const now = new Date();
  // TTL deletion runs only about once a minute, so expiry is checked here too.
  const expired = { $lte: [{ $ifNull: ["$expiresAt", now] }, now] };
  const counter = await LoginAttemptModel.findOneAndUpdate(
    { _id: id },
    [
      {
        $set: {
          count: { $cond: [expired, 1, { $add: ["$count", 1] }] },
          expiresAt: { $cond: [expired, new Date(now.getTime() + windowMs), "$expiresAt"] },
        },
      },
    ],
    { upsert: true, returnDocument: "after", updatePipeline: true },
  ).lean();
  return counter?.count ?? Infinity;
}

/** An id that does not reveal what it was made from. */
export function counterId(...parts: string[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
