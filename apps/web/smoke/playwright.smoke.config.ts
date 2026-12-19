import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { readSmokeSettings } from "./guard.ts";

/**
 * The live smoke test: one manual run against a real deployed site. It is not part of
 * `pnpm test:e2e` (that config only looks in /e2e) and nothing in CI starts it. With no
 * SMOKE_BASE_URL it stops with a plain message instead of trying anything.
 *
 * Nothing that could hold a secret is kept: no trace, no video, no screenshot, no HTML report, and
 * no saved sign-in. The sign-in lives in memory for the length of the run.
 */
const guard = readSmokeSettings(process.env);
if (!guard.ok) {
  console.error(guard.message);
  process.exit(2);
}

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  // One long test: a real AI read takes up to a couple of minutes, and there are two of them.
  timeout: 15 * 60_000,
  reporter: [["list"]],
  outputDir: join(tmpdir(), "clearfile-smoke-output"),
  expect: { timeout: 15_000 },
  use: {
    baseURL: guard.settings.baseUrl,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  projects: [
    {
      name: "smoke",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } },
    },
  ],
});
