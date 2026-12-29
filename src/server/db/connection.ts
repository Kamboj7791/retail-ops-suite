import "server-only";
import mongoose from "mongoose";
import { getEnv } from "@/config/env";

// Survives hot reloads in development and warm invocations in serverless.
const globalStore = globalThis as typeof globalThis & {
  __mongooseConnection?: Promise<typeof mongoose>;
};

export function connectToDatabase(): Promise<typeof mongoose> {
  globalStore.__mongooseConnection ??= mongoose
    .connect(getEnv().MONGODB_URI, {
      // Indexes are created by an explicit script, not on every cold start.
      autoIndex: false,
      autoCreate: false,
      // Fail fast instead of queueing operations while disconnected.
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5_000,
      writeConcern: { w: "majority" },
    })
    .catch((error: unknown) => {
      // Do not cache a failure: the next request must be able to reconnect.
      globalStore.__mongooseConnection = undefined;
      throw error;
    });

  return globalStore.__mongooseConnection;
}

export async function disconnectFromDatabase(): Promise<void> {
  globalStore.__mongooseConnection = undefined;
  await mongoose.disconnect();
}
