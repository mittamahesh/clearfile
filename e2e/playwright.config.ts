import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { hashPassword } from "../apps/web/src/lib/auth/password.ts";
import { AUTH_PASSWORD, AUTH_PEOPLE, AUTH_PORT } from "./auth-fixtures";
import { GATEWAY_KEY, GATEWAY_URL } from "./gateway-fixtures";
import { E2E_DATABASE_PORT, E2E_DATABASE_URL, PEOPLE_PORT } from "./people-fixtures";

const PORT = 3100;
/** A second copy of the app with live AI switched on (with a made-up key), for the upload checks. */
const LIVE_PORT = 3101;
/**
 * A fourth copy asked to run a live workspace with no database set up. That needs no database, and
 * proves the built app fails closed: a 503 everywhere and a health check that says why.
 */
const NO_DATABASE_PORT = 3103;

/**
 * A third copy of the app with sign-in on, for e2e/auth.spec.ts. Everything it needs is made up
 * here, when the config is read: a random session secret, and three people (a processor, a closer
 * and a manager) who share one throwaway password that is only in e2e/auth-fixtures.ts. The hash
 * is made by the app's own helper. AI stays in recorded mode, so nothing leaves the machine.
 */
const authUsers = JSON.stringify(
  await Promise.all(
    AUTH_PEOPLE.map(async (person) => ({
      ...person,
      hash: await hashPassword(AUTH_PASSWORD, { N: 16384, r: 8, p: 1 }),
    })),
  ),
);

/**
 * End-to-end and accessibility checks. Not part of `pnpm test`.
 * Run `pnpm test:e2e` (builds nothing: run `pnpm --filter @clearfile/web build` first,
 * or start `pnpm --filter @clearfile/web dev -p 3100` yourself).
 */
// The checks that need the live workspace and the scripted AI gateway are in files named
// `live-*.spec.ts`. CI runs them as their own job (E2E_SUITE=live) next to the rest (E2E_SUITE=core),
// so neither job outgrows its time limit. With nothing set, everything runs (the local default).
const LIVE_SPECS = "**/live-*.spec.ts";
const SUITE = process.env.E2E_SUITE;

export default defineConfig({
  testDir: ".",
  testMatch: SUITE === "live" ? LIVE_SPECS : "**/*.spec.ts",
  ...(SUITE === "core" ? { testIgnore: LIVE_SPECS } : {}),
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
  webServer: [
    {
      command: `pnpm --filter @clearfile/web exec next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Live mode only changes what happens to a PDF. The key is a placeholder, and the model
      // address is a port nothing listens on, so no request ever leaves the machine: every model
      // call here fails at once, and the checks prove that each failure keeps the file with a person.
      command: `pnpm --filter @clearfile/web exec next start -p ${LIVE_PORT}`,
      url: `http://localhost:${LIVE_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        AI_MODE: "live",
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "placeholder-not-a-real-key",
        GEMINI_BASE_URL: "http://127.0.0.1:9",
      },
    },
    {
      command: `pnpm --filter @clearfile/web exec next start -p ${AUTH_PORT}`,
      url: `http://localhost:${AUTH_PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        AUTH_MODE: "password",
        SESSION_SECRET: randomBytes(48).toString("base64"),
        CLEARFILE_USERS: authUsers,
      },
    },
    {
      command: `pnpm --filter @clearfile/web exec next start -p ${NO_DATABASE_PORT}`,
      url: `http://localhost:${NO_DATABASE_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        WORKSPACE_MODE: "live",
        AUTH_MODE: "password",
        SESSION_SECRET: randomBytes(48).toString("base64"),
        CLEARFILE_USERS: authUsers,
        // No database address, on purpose, and none inherited from the machine this runs on.
        DATABASE_URL: "",
        POSTGRES_URL: "",
      },
    },
    {
      // A throwaway Postgres for the live copy below: pglite behind a local socket. Nothing real.
      command: "node test-database.ts",
      port: E2E_DATABASE_PORT,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // A scripted stand-in for the AI gateway (e2e/fake-gateway.ts): the live workspace below
      // reads documents through it, so every answer, and every failure, is chosen by the test.
      command: "node fake-gateway.ts",
      url: `${GATEWAY_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // A live workspace on that database, with sign-in on and the three made-up people. People
      // added in the app are saved in it. AI is on, and its gateway is the scripted stand-in above
      // (a made-up key, an address on this machine), so nothing leaves the machine. The daily
      // limits are high so a long run is never stopped by them; a test of the limit starts its own copy.
      command: `pnpm --filter @clearfile/web exec next start -p ${PEOPLE_PORT}`,
      url: `http://localhost:${PEOPLE_PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        WORKSPACE_MODE: "live",
        AUTH_MODE: "password",
        SESSION_SECRET: randomBytes(48).toString("base64"),
        CLEARFILE_USERS: authUsers,
        DATABASE_URL: E2E_DATABASE_URL,
        OFFICE_NAME: "Example Title Office",
        MODELGATE_API_KEY: GATEWAY_KEY,
        AI_BASE_URL: GATEWAY_URL,
        AI_UPLOADS_PER_USER_PER_DAY: "10000",
        AI_UPLOADS_PER_DAY: "10000",
      },
    },
  ],
});
