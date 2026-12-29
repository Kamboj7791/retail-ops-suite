import mongoose from "mongoose";
import { afterAll, beforeAll, inject, vi } from "vitest";
import { connectToDatabase, disconnectFromDatabase } from "@/server/db/connection";

/** Points the application's own connection code at an isolated test database. */
export function setupTestDatabase() {
  beforeAll(async () => {
    const uri = new URL(inject("mongoUri"));
    uri.pathname = `/test_${crypto.randomUUID().slice(0, 8)}`;
    vi.stubEnv("MONGODB_URI", uri.toString());
    await connectToDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectFromDatabase();
    vi.unstubAllEnvs();
  });
}
