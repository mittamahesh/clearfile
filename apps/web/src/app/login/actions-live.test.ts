// Signing in to a live office whose database cannot be reached: nobody is signed in, and the
// person is told so in plain words (not the framework's error page).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
  headers: async () => ({ get: () => null }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@clearfile/db", async (original) =>
  (await import("../../lib/test-support/live-db")).withPglite(await original()),
);

import { resetLoginThrottle } from "../../lib/auth/login";
import { SESSION_COOKIE } from "../../lib/auth/session";
import { resetDb } from "../../lib/live-db";
import { DATABASE_UNREACHABLE_MESSAGE } from "../../lib/live-mode";
import { resetLive } from "../../lib/live-workspace";
import { resetRuntime } from "../../lib/runtime";
import { TEST_PASSWORD } from "../../lib/test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "../../lib/test-support/live-db";
import { loginAction } from "./actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => {
  jar.clear();
  resetLoginThrottle();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetRuntime();
  await resetLive();
  await resetDb();
  await freshDatabase();
});

describe("loginAction when the database cannot be reached", () => {
  it("signs nobody in and says so in plain words, keeping the email", async () => {
    testDb.down = true;
    const result = await loginAction(
      null,
      form({ email: "pat@example.test", password: TEST_PASSWORD }),
    );
    expect(result).toEqual({ message: DATABASE_UNREACHABLE_MESSAGE, email: "pat@example.test" });
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("signs the same person in once the database is back", async () => {
    testDb.down = true;
    await loginAction(null, form({ email: "pat@example.test", password: TEST_PASSWORD }));
    testDb.down = false;
    await expect(
      loginAction(null, form({ email: "pat@example.test", password: TEST_PASSWORD })),
    ).rejects.toThrow("redirect:/");
    expect(jar.has(SESSION_COOKIE)).toBe(true);
  });
});
