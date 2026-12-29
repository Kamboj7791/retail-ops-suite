import "server-only";
import { z } from "zod";

const requestKeySchema = z
  .string({ error: "The Idempotency-Key header is required." })
  .regex(/^[\w-]{16,64}$/, "The Idempotency-Key header needs 16 to 64 letters, digits, dashes or underscores.");

/** Made by the client once per intended change and repeated on retries. */
export const readRequestKey = (request: Request): string =>
  requestKeySchema.parse(request.headers.get("idempotency-key") ?? undefined);
