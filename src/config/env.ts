import "server-only";
import { z } from "zod";

function namesDatabase(uri: string): boolean {
  // Multi-host URIs are not valid WHATWG URLs, so match the path directly.
  return /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri);
}

/** An empty line in an .env file means "not set". */
const optional = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const modelId = z.string().regex(/^~?[\w.-]+\/[\w.:-]+$/, "must look like provider/model");

const envSchema = z.object({
  MONGODB_URI: z
    .string({ error: "is required" })
    .regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://")
    .refine(namesDatabase, "must include a database name, e.g. ...mongodb.net/godown"),
  // Read by Auth.js itself; validated here so that a weak or missing value stops startup.
  AUTH_SECRET: z.string({ error: "is required" }).min(32, "must have at least 32 characters"),
  AUTH_URL: z.url("must be a full URL").optional(),
  // Without a key the assistant is switched off and everything else works.
  OPENROUTER_API_KEY: optional(z.string().min(20, "is too short")),
  OPENROUTER_MODEL: optional(modelId),
  OPENROUTER_FALLBACK_MODELS: z
    .string()
    .default("")
    .transform((list) => list.split(",").map((id) => id.trim()).filter(Boolean))
    .pipe(z.array(modelId).max(3, "can name at most 3 models")),
}).refine(({ OPENROUTER_API_KEY, OPENROUTER_MODEL }) => !OPENROUTER_API_KEY || OPENROUTER_MODEL, {
  path: ["OPENROUTER_MODEL"],
  message: "is required together with OPENROUTER_API_KEY",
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
