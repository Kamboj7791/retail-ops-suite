import "server-only";
import type { z } from "zod";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Validates the query string. Unknown parameters are errors when the schema is strict. */
export function readQuery<Schema extends z.ZodType>(request: Request, schema: Schema): z.infer<Schema> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

/** For pages: a mistyped or outdated address drops the wrong part instead of failing. */
export async function readPageQuery<Schema extends z.ZodType>(
  searchParams: SearchParams,
  schema: Schema,
): Promise<z.infer<Schema>> {
  const given = Object.entries(await searchParams).filter(([, value]) => typeof value === "string" && value !== "");
  const result = schema.safeParse(Object.fromEntries(given));
  if (result.success) return result.data;
  const wrong = result.error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys" ? issue.keys : [String(issue.path[0])],
  );
  return schema.parse(Object.fromEntries(given.filter(([name]) => !wrong.includes(name))));
}
