import mongoose, { type ClientSession } from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import { GET } from "@/app/api/v1/health/route";
import { connectToDatabase, disconnectFromDatabase } from "@/server/db/connection";
import { withTransaction } from "@/server/db/transaction";
import { normalizeError } from "@/server/errors/normalize-error";
import { startNetworkProxy } from "../support/network-proxy";

type Counter = { _id: string; units: number };

let proxy: Awaited<ReturnType<typeof startNetworkProxy>>;

const counters = () => mongoose.connection.collection<Counter>("counters");
const allUnits = async () => (await counters().find().sort({ _id: 1 }).toArray()).map((counter) => counter.units);
const health = async () => (await GET(new Request("http://test.local/api/v1/health"), undefined)).status;

beforeAll(async () => {
  const [, host, port] = /^mongodb:\/\/([^:/,]+):(\d+)/.exec(inject("mongoUri")) ?? [];
  if (!host || !port) throw new Error("Expected a mongodb://host:port test URI");
  proxy = await startNetworkProxy({ host, port: Number(port) });
  // A direct connection keeps the driver from discovering a route around the proxy.
  vi.stubEnv("MONGODB_URI", `mongodb://127.0.0.1:${proxy.port}/test_outage?directConnection=true`);
  await connectToDatabase();
});

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await counters().deleteMany({});
  await counters().insertMany([
    { _id: "a", units: 1 },
    { _id: "b", units: 0 },
  ]);
});

afterEach(() => {
  proxy.goOnline();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectFromDatabase();
  await proxy.close();
  vi.unstubAllEnvs();
});

describe("network outages", () => {
  it("answers 503 during an outage and recovers without a restart", async () => {
    expect(await health()).toBe(200);
    proxy.goOffline();
    expect(await health()).toBe(503);
    proxy.goOnline();
    await expect.poll(health, { timeout: 15_000 }).toBe(200);
  });

  it("applies a transaction exactly once when the connection drops halfway", async () => {
    let attempts = 0;
    await withTransaction(async (session) => {
      attempts += 1;
      await counters().updateOne({ _id: "a" }, { $inc: { units: -1 } }, { session });
      if (attempts === 1) proxy.dropConnections();
      await counters().updateOne({ _id: "b" }, { $inc: { units: 1 } }, { session });
    });
    expect(attempts).toBe(2);
    expect(await allUnits()).toEqual([0, 1]);
  });

  it("leaves nothing half saved when the database disappears mid-transaction", async () => {
    let orphan: ClientSession["id"];
    const error = await withTransaction(async (session) => {
      orphan = session.id;
      await counters().updateOne({ _id: "a" }, { $inc: { units: -1 } }, { session });
      proxy.goOffline();
      await counters().updateOne({ _id: "b" }, { $inc: { units: 1 } }, { session });
    }).catch((thrown: unknown) => thrown);

    expect(orphan).toBeDefined();
    expect(normalizeError(error).code).toBe("SERVICE_UNAVAILABLE");
    proxy.goOnline();
    await expect.poll(health, { timeout: 15_000 }).toBe(200);
    expect(await allUnits()).toEqual([1, 0]);

    // The abort never reached the server, so it still holds the record until its
    // own limit (60 seconds by default). Writers must get a clear, retryable error.
    const takeLastUnit = () =>
      withTransaction(
        (session) => counters().updateOne({ _id: "a", units: { $gte: 1 } }, { $inc: { units: -1 } }, { session }),
        { deadlineMs: 300 },
      );
    await expect(takeLastUnit()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await allUnits()).toEqual([1, 0]);

    // End the orphan now, as the server would, and the record is usable again.
    await mongoose.connection.db?.admin().command({ killSessions: [orphan] });
    expect((await takeLastUnit()).modifiedCount).toBe(1);
    expect(await allUnits()).toEqual([0, 0]);
  });
});
