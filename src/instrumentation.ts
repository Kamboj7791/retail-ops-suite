/** Runs once per server start: a misconfigured deployment fails here, loudly. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getEnv } = await import("@/config/env");
  getEnv();
}
