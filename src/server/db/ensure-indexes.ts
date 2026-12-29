import "server-only";
import { isDeepStrictEqual } from "node:util";
import { connectToDatabase } from "./connection";
import { ALL_MODELS } from "./models";
import { INVENTORY_VALIDATOR, InventoryModel } from "./models/inventory";

/** Creates missing collections, indexes and database rules. It never drops anything. */
export async function ensureIndexes(): Promise<void> {
  const { connection } = await connectToDatabase();
  for (const model of ALL_MODELS) {
    await model.createCollection();
    await model.createIndexes();
  }

  // Changing a rule needs more rights than creating a collection, so skip it if up to date.
  const name = InventoryModel.collection.name;
  const [current] = await connection.db!.listCollections({ name }).toArray();
  const options = current && "options" in current ? current.options : undefined;
  if (!isDeepStrictEqual(options?.validator, INVENTORY_VALIDATOR)) {
    await connection.db!.command({ collMod: name, validator: INVENTORY_VALIDATOR });
  }
}
