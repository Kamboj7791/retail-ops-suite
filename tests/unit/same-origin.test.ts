import { describe, expect, it } from "vitest";
import { apiHandler } from "@/server/http/api-handler";

const send = async (method: string, headers: Record<string, string>) =>
  (await apiHandler(async () => Response.json({}))(new Request("https://app.test/api", { method, headers }), undefined))
    .status;

describe("cross-site requests", () => {
  it("allows changes from the application itself", async () => {
    expect(await send("POST", { origin: "https://app.test" })).toBe(200);
  });

  it.each(["https://evil.test", "https://app.test.evil.test", "https://app.test:8443", "null"])(
    "refuses changes from %s",
    async (origin) => {
      for (const method of ["POST", "PATCH", "PUT", "DELETE"]) expect(await send(method, { origin })).toBe(403);
    },
  );

  it("allows clients that send no Origin, which are not browsers", async () => {
    expect(await send("POST", {})).toBe(200);
  });

  it("does not restrict reading", async () => {
    expect(await send("GET", { origin: "https://evil.test" })).toBe(200);
  });
});
