import "server-only";
import { z } from "zod";

function namesDatabase(uri: string): boolean {
  // Multi-host URIs are not valid WHATWG URLs, so match the path directly.
  return /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri);
}

const envSchema = z.object({
  MONGODB_URI: z
    .string({ error: "is required" })
    .regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://")
    .refine(namesDatabase, "must include a database name, e.g. ...mongodb.net/godown"),
});

export type Env = z.infer<typeof envSchema>;

/** Validates raw variables. Error messages name variables but never echo values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `  - ${issue.path.join(".")} ${issue.message}`);
  throw new Error(`Invalid environment variables:\n${problems.join("\n")}\nSee .env.example.`);
}

let cached: Env | undefined;

/** Read lazily so that `next build` does not need production secrets. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
