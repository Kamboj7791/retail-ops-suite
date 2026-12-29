import "server-only";
import { countInWindow, counterId as digest } from "@/server/db/count-in-window";
import { LoginAttemptModel } from "@/server/db/models/login-attempt";

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Three counters, so one attacker cannot lock out everyone else:
 *   - one address guessing one account,
 *   - one address trying many accounts,
 *   - many addresses guessing one account.
 */
function countersFor(email: string, ip: string) {
  return [
    { id: digest("account+ip", email, ip), limit: 5 },
    { id: digest("ip", ip), limit: 30 },
    { id: digest("account", email), limit: 50 },
  ];
}

/**
 * Counts an attempt before the password is checked. Counting afterwards would let
 * a burst of parallel guesses all pass before the first failure is recorded.
 * Returns false when the attempt must be refused.
 */
export async function registerLoginAttempt(email: string, ip: string): Promise<boolean> {
  // In order, stopping at the first refusal: blocked attempts from one address must
  // not use up the account-wide allowance and lock out the real user.
  for (const { id, limit } of countersFor(email, ip)) {
    if ((await countInWindow(id, WINDOW_MS)) > limit) return false;
  }
  return true;
}

/** A correct password is not a failure, so take the attempt back. */
export async function clearLoginAttempts(email: string, ip: string): Promise<void> {
  const [pair, ...shared] = countersFor(email, ip);
  await Promise.all([
    LoginAttemptModel.deleteOne({ _id: pair?.id }),
    LoginAttemptModel.updateMany(
      { _id: { $in: shared.map(({ id }) => id) }, count: { $gt: 0 } },
      { $inc: { count: -1 } },
    ),
  ]);
}
