import "server-only";
import type { z } from "zod";
import { AppError } from "@/server/errors/app-error";

const MAX_BODY_BYTES = 100_000;

/** Reads and validates a JSON body, stopping as soon as it exceeds the limit. */
export async function readJson<Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.infer<Schema>> {
  const text = await readLimitedText(request);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_FAILED", "The request body is not valid JSON.");
  }
  return schema.parse(body);
}

async function readLimitedText(request: Request): Promise<string> {
  if (!request.body) return "";

  const decoder = new TextDecoder();
  const reader = request.body.getReader();
  let bytes = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new AppError("PAYLOAD_TOO_LARGE", "The request body is too large.");
    }
    text += decoder.decode(value, { stream: true });
  }
}
