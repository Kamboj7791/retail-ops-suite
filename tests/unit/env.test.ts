import { describe, expect, it } from "vitest";
import { parseEnv } from "@/config/env";

describe("parseEnv", () => {
  it.each([
    "mongodb+srv://user:pass@cluster.example.net/godown?retryWrites=true",
    "mongodb://a.example:27017,b.example:27017/godown?replicaSet=rs0",
  ])("accepts %s", (MONGODB_URI) => {
    expect(parseEnv({ MONGODB_URI })).toEqual({ MONGODB_URI });
  });

  it("names a missing variable", () => {
    expect(() => parseEnv({})).toThrow(/MONGODB_URI is required/);
  });

  it("rejects a URI without a database name, which would silently use `test`", () => {
    expect(() => parseEnv({ MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0" })).toThrow(/database name/);
  });

  it("does not leak the value in the error", () => {
    expect(() => parseEnv({ MONGODB_URI: "postgres://user:hunter2@host/db" })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("hunter2") }),
    );
  });
});
