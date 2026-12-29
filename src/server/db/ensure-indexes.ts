import "server-only";
import { connectToDatabase } from "./connection";
import { ALL_MODELS } from "./models";

/** Creates missing collections and indexes. It never drops anything. */
export async function ensureIndexes(): Promise<void> {
  await connectToDatabase();
  for (const model of ALL_MODELS) {
    await model.createCollection();
    await model.createIndexes();
  }
}
