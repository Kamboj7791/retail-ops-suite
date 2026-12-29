import "server-only";
import type { Schema } from "mongoose";

const CHANGES = [
  "updateOne",
  "updateMany",
  "replaceOne",
  "findOneAndUpdate",
  "findOneAndReplace",
  "findOneAndDelete",
  "deleteOne",
  "deleteMany",
] as const;

/** Schema plugin for audit records: they can be added and read, never changed or removed. */
export function appendOnly(schema: Schema) {
  const refuse = () => {
    throw new Error("Audit records cannot be changed or deleted.");
  };

  schema.pre([...CHANGES], { query: true, document: true }, refuse);
  schema.pre("save", function () {
    if (!this.isNew) refuse();
  });
  schema.pre("bulkWrite", function (operations: unknown) {
    if ((operations as object[]).some((operation) => !("insertOne" in operation))) refuse();
  });
}
