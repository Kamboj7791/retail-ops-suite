import "server-only";
import type { ClientSession } from "mongoose";
import { AppError } from "@/server/errors/app-error";
import { connectToDatabase } from "./connection";

const DEFAULT_DEADLINE_MS = 10_000;

/**
 * Runs `work` in a MongoDB transaction: every write commits, or none do.
 *
 * The driver retries on write conflicts and transient errors, so `work` may run
 * more than once. It must therefore:
 *   - pass `session` to every operation,
 *   - run operations one at a time (sessions do not support parallel operations),
 *   - do nothing irreversible outside the database,
 *   - let database errors propagate; swallowing one breaks the retry logic.
 *
 * The driver allows 120 seconds of retries, longer than a request should live,
 * and its `timeoutMS` option is a no-op. We stop starting new attempts once
 * `deadlineMs` has passed.
 */
export async function withTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
  { deadlineMs = DEFAULT_DEADLINE_MS }: { deadlineMs?: number } = {},
): Promise<T> {
  const db = await connectToDatabase();
  const session = await db.startSession();
  const startedAt = performance.now();
  let attempts = 0;

  try {
    return await session.withTransaction(
      async () => {
        attempts += 1;
        if (attempts > 1 && performance.now() - startedAt > deadlineMs) {
          throw new AppError("SERVICE_UNAVAILABLE", "The system is busy. Nothing was changed; please try again.");
        }
        return work(session);
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      },
    );
  } finally {
    await session.endSession();
  }
}
