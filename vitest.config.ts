import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path("./src"),
      // "server-only" throws outside a React Server Components bundler.
      "server-only": path("./tests/support/server-only.ts"),
      "next/headers": path("./tests/support/next-headers.ts"),
    },
  },
  test: {
    // Auth.js reads its secret on import, before any test code runs.
    env: { AUTH_SECRET: "test-secret-that-is-long-enough-to-pass" },
    projects: [
      {
        extends: true,
        test: { name: "unit", environment: "node", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          // Processed by Vite so that the next/headers alias applies inside it too.
          server: { deps: { inline: ["next-auth"] } },
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/support/replica-set.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
