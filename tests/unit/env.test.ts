import { describe, expect, it } from "vitest";
import { parseEnv } from "@/config/env";

const valid = {
  MONGODB_URI: "mongodb+srv://user:pass@cluster.example.net/godown?retryWrites=true",
  AUTH_SECRET: "a-secret-with-more-than-32-characters",
};

describe("parseEnv", () => {
  it.each([valid.MONGODB_URI, "mongodb://a.example:27017,b.example:27017/godown?replicaSet=rs0"])(
    "accepts %s",
    (MONGODB_URI) => {
      expect(parseEnv({ ...valid, MONGODB_URI })).toEqual({ ...valid, MONGODB_URI });
    },
  );

  it("names every missing variable at once", () => {
    expect(() => parseEnv({})).toThrow(/MONGODB_URI is required[\s\S]*AUTH_SECRET is required/);
  });

  it("rejects a URI without a database name, which would silently use `test`", () => {
    expect(() => parseEnv({ ...valid, MONGODB_URI: "mongodb://localhost:27017/?replicaSet=rs0" })).toThrow(
      /database name/,
    );
  });

  it("rejects a short AUTH_SECRET", () => {
    expect(() => parseEnv({ ...valid, AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET must have at least 32/);
  });

  it("does not leak values in the error", () => {
    expect(() => parseEnv({ MONGODB_URI: "postgres://user:hunter2@host/db", AUTH_SECRET: "tooshort-xyz" })).toThrow(
      expect.objectContaining({ message: expect.not.stringMatching(/hunter2|xyz/) }),
    );
  });
});
