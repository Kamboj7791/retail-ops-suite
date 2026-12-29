// Starts Vitest from a canonical path. VS Code terminals on Windows can open in
// "c:\" instead of "C:\"; Node then loads Vitest under both spellings and no test
// registers. The path must be right before Vitest loads, so its config is too late.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const root = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const vitest = join(root, "node_modules", "vitest", "vitest.mjs");

const { status } = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
process.exit(status ?? 1);
