import { afterEach, describe, expect, it, vi } from "vitest";
import { setupTestDatabase } from "../support/test-database";
import { connectToDatabase, disconnectFromDatabase } from "@/server/db/connection";
import { GET } from "@/app/api/v1/health/route";

setupTestDatabase();
afterEach(() => vi.restoreAllMocks());

const health = () => GET(new Request("http://test.local/api/v1/health"), undefined);

describe("database connection", () => {
  it("shares one connection between concurrent callers", async () => {
    const [first, second] = await Promise.all([connectToDatabase(), connectToDatabase()]);
    expect(first.connection.id).toBe(second.connection.id);
    expect(connectToDatabase()).toBe(connectToDatabase());
  });

  it("reports healthy when the database answers", async () => {
    const response = await health();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("returns 503 while unreachable, then recovers on the next request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await disconnectFromDatabase();
    const mongoose = (await import("mongoose")).default;
    const connect = vi.spyOn(mongoose, "connect").mockRejectedValueOnce(
      new mongoose.mongo.MongoNetworkError("connection refused"),
    );
    expect((await health()).status).toBe(503);
    expect((await health()).status).toBe(200);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});
