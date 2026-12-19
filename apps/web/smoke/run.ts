// `pnpm --filter @clearfile/web smoke`. Checks the settings first, so a missing one gives a short
// plain message and a non-zero exit instead of a Playwright stack trace, then hands over to
// Playwright with the smoke config. The environment is passed on as it is; nothing is printed.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readSmokeSettings } from "./guard.ts";

const guard = readSmokeSettings(process.env);
if (!guard.ok) {
  console.error(guard.message);
  process.exit(2);
}

const playwrightCli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const config = fileURLToPath(new URL("./playwright.smoke.config.ts", import.meta.url));
const run = spawnSync(process.execPath, [playwrightCli, "test", "-c", config], {
  stdio: "inherit",
  env: process.env,
});
process.exit(run.status ?? 1);
