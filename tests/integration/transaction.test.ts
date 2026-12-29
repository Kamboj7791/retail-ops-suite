import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withTransaction } from "@/server/db/transaction";
import { AppError } from "@/server/errors/app-error";
import { normalizeError } from "@/server/errors/normalize-error";
import { setupTestDatabase } from "../support/test-database";

type Counter = { _id: string; units: number };

setupTestDatabase();

const counters = () => mongoose.connection.collection<Counter>("counters");
const units = async (id: string) => (await counters().findOne({ _id: id }))?.units;

beforeEach(async () => {
  await counters().deleteMany({});
  await counters().insertMany([
    { _id: "a", units: 1 },
    { _id: "b", units: 0 },
  ]);
});

describe("withTransaction on a real replica set", () => {
  it("commits every write and returns the result", async () => {
    const result = await withTransaction(async (session) => {
      await counters().updateOne({ _id: "a" }, { $inc: { units: -1 } }, { session });
      await counters().updateOne({ _id: "b" }, { $inc: { units: 1 } }, { session });
      return "moved";
    });
    expect(result).toBe("moved");
    expect([await units("a"), await units("b")]).toEqual([0, 1]);
  });

  it("rolls back earlier writes when a later step fails, without retrying", async () => {
    let attempts = 0;
    const work = withTransaction(async (session) => {
      attempts += 1;
      await counters().updateOne({ _id: "a" }, { $inc: { units: -1 } }, { session });
      throw new AppError("CONFLICT", "second step failed");
    });
    await expect(work).rejects.toMatchObject({ code: "CONFLICT" });
    expect(attempts).toBe(1);
    expect(await units("a")).toBe(1);
  });

  it("retries a genuine write conflict, and the retry sees the winner's change", async () => {
    let attempts = 0;
    const bothRead = Promise.withResolvers<void>();

    const slow = withTransaction(async (session) => {
      attempts += 1;
      const before = await counters().findOne({ _id: "a" }, { session });
      if (attempts === 1) await bothRead.promise;
      await counters().updateOne({ _id: "a" }, { $inc: { units: 10 } }, { session });
      return before?.units;
    });

    while (attempts === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    // Give the snapshot read time to finish before another writer commits.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await counters().updateOne({ _id: "a" }, { $set: { units: 5 } });
    bothRead.resolve();

    expect(await slow).toBe(5);
    expect(attempts).toBe(2);
    expect(await units("a")).toBe(15);
  });

  it("lets exactly one of 20 concurrent transactions take the last unit", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        withTransaction(async (session) => {
          const taken = await counters().updateOne(
            { _id: "a", units: { $gte: 1 } },
            { $inc: { units: -1 } },
            { session },
          );
          if (taken.modifiedCount === 0) throw new AppError("INSUFFICIENT_STOCK", "none left");
        }),
      ),
    );
    const failures = results.filter((result) => result.status === "rejected");
    expect(failures).toHaveLength(19);
    expect(failures.every((failure) => failure.reason.code === "INSUFFICIENT_STOCK")).toBe(true);
    expect(await units("a")).toBe(0);
  });

  it("keeps retrying conflicts until the deadline, then stops with a clear error", async () => {
    // A controlled clock: real time would make this depend on machine speed.
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    let attempts = 0;

    const work = withTransaction(
      async (session) => {
        attempts += 1;
        await counters().findOne({ _id: "a" }, { session });
        // Always conflicts: another writer commits after our snapshot was taken.
        await counters().updateOne({ _id: "a" }, { $inc: { units: 1 } });
        if (attempts === 3) now = 1_001;
        await counters().updateOne({ _id: "a" }, { $inc: { units: 100 } }, { session });
      },
      { deadlineMs: 1_000 },
    );

    await expect(work).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    clock.mockRestore();
    expect(attempts).toBe(3);
    expect(await units("a")).toBe(4);
  });
});

describe("normalizeError with real driver errors", () => {
  it("maps a duplicate key to CONFLICT without exposing the key", async () => {
    const error = await counters()
      .insertOne({ _id: "a", units: 1 })
      .catch((thrown: unknown) => thrown);
    const normalized = normalizeError(error);
    expect(normalized.code).toBe("CONFLICT");
    expect(normalized.message).not.toContain("_id");
  });
});
