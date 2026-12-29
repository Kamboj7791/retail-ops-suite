import "server-only";
import type { z } from "zod";

/** Validates the query string. Unknown parameters are errors when the schema is strict. */
export function readQuery<Schema extends z.ZodType>(request: Request, schema: Schema): z.infer<Schema> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}
