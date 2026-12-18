import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * End-to-end and accessibility checks. Not part of `pnpm test`.
 * Run `pnpm test:e2e` (builds nothing: run `pnpm --filter @clearfile/web build` first,
 * or start `pnpm --filter @clearfile/web dev -p 3100` yourself).
 */
export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  // The demo workspace lives in the server's memory and is shared by every test, so tests that
  // change it run one at a time and put the morning back first (see helpers.ts).
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } },
    },
    {
      name: "phone",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
  webServer: {
    command: `pnpm --filter @clearfile/web exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
