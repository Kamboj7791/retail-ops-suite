import { mongo } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "@/server/errors/app-error";
import { apiHandler } from "@/server/http/api-handler";
import { readJson } from "@/server/http/read-json";

const request = (body?: string) => new Request("http://test.local/api", { method: "POST", body });

async function failWith(error: unknown) {
  const response = await apiHandler(async () => {
    throw error;
  })(request(), undefined);
  return { response, body: await response.json() };
}

afterEach(() => vi.restoreAllMocks());

describe("apiHandler", () => {
  it("passes a successful response through with a request id and no caching", async () => {
    const response = await apiHandler(async () => Response.json({ ok: true }, { status: 201 }))(request(), undefined);
    expect(response.status).toBe(201);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("maps an AppError to its status, message and details", async () => {
    const { response, body } = await failWith(new AppError("INSUFFICIENT_STOCK", "Only 2 left.", { available: 2 }));
    expect(response.status).toBe(409);
    expect(body.error).toMatchObject({ code: "INSUFFICIENT_STOCK", message: "Only 2 left.", details: { available: 2 } });
    expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
  });

  it("hides the message of an unexpected error but logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { response, body } = await failWith(new Error("connect to 10.0.0.5 with password x"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("10.0.0.5");
    expect(log).toHaveBeenCalledOnce();
  });

  it("maps a lost database connection to 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { response } = await failWith(new mongo.MongoNetworkError("socket closed"));
    expect(response.status).toBe(503);
  });
});

describe("readJson", () => {
  const schema = z.strictObject({ quantity: z.int().positive() });
  const call = async (body: string) => {
    const response = await apiHandler(async (req) => Response.json(await readJson(req, schema)))(request(body), undefined);
    return { status: response.status, body: await response.json() };
  };

  it("returns validated data", async () => {
    expect(await call('{"quantity":3}')).toEqual({ status: 200, body: { quantity: 3 } });
  });

  it("reports which field failed", async () => {
    const { status, body } = await call('{"quantity":-1}');
    expect(status).toBe(400);
    expect(body.error.details.fields[0].path).toBe("quantity");
  });

  it("rejects unknown fields, such as an injected companyId", async () => {
    expect((await call('{"quantity":1,"companyId":"other"}')).status).toBe(400);
  });

  it("rejects malformed JSON", async () => {
    expect((await call("{")).status).toBe(400);
  });

  it("rejects an oversized body", async () => {
    expect((await call(`"${"x".repeat(100_001)}"`)).status).toBe(413);
  });
});
