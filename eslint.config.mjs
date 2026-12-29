import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([".next/**", "out/**", "coverage/**", ".data/**", "next-env.d.ts"]),
  {
    rules: {
      "no-console": ["error", { allow: ["error", "warn"] }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // Client code must never pull in database or secret-bearing modules.
    files: ["src/components/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@/server/*"], message: "UI code must not import server modules." }] },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/auth/identity.ts", "src/server/db/tenant-scope.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "Property[key.name='crossTenant']", message: "Only sign-in may query across companies." },
      ],
    },
  },
  { files: ["scripts/**"], rules: { "no-console": "off" } },
]);
