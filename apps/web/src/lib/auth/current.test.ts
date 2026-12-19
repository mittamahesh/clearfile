import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

import { ACTOR_COOKIE } from "../acting-user";
import { passwordEnv, TEST_SECRET, TEST_USERS } from "../test-support/auth-fixtures";
import {
  actAsAvailable,
  assertActAsAllowed,
  currentSession,
  getActingRole,
  requireSession,
  signedInEmail,
} from "./current";
import { SESSION_COOKIE, signSession, startSession } from "./session";
import { parseUsers } from "./users";

const users = parseUsers(JSON.stringify(TEST_USERS));
const cookieFor = (email: string, secret = TEST_SECRET, now = Date.now()) => {
  const user = users.find((u) => u.email === email);
  if (user === undefined) throw new Error("fixture");
  return signSession(startSession(user, now), secret);
};
const useEnv = (env: Record<string, string>) => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
};

beforeEach(() => {
  jar.clear();
  vi.stubEnv("AUTH_MODE", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("with sign-in off", () => {
  it("has no session, never redirects, and reads the Act as cookie", async () => {
    jar.set(SESSION_COOKIE, cookieFor("max@example.test"));
    expect(await currentSession()).toBeNull();
    expect(await requireSession()).toBeNull();
    expect(await signedInEmail()).toBeNull();
    expect(await getActingRole()).toBe("closer");
    jar.set(ACTOR_COOKIE, "processor");
    expect(await getActingRole()).toBe("processor");
    expect(actAsAvailable()).toBe(true);
    expect(() => assertActAsAllowed()).not.toThrow();
  });
});

describe("with sign-in on", () => {
  beforeEach(() => useEnv(passwordEnv()));

  it("knows the signed-in person from the cookie", async () => {
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test"));
    expect(await currentSession()).toMatchObject({ email: "pat@example.test", role: "processor" });
    expect(await requireSession()).toMatchObject({ role: "processor" });
    expect(await signedInEmail()).toBe("pat@example.test");
    expect(actAsAvailable()).toBe(false);
  });

  it("acts as the session's role and ignores a forged Act as cookie", async () => {
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test"));
    jar.set(ACTOR_COOKIE, "manager");
    expect(await getActingRole()).toBe("processor");
    jar.set(ACTOR_COOKIE, "closer");
    expect(await getActingRole()).toBe("processor");
  });

  it("sends a request with no session, or a bad one, to the sign-in page", async () => {
    await expect(requireSession()).rejects.toThrow("redirect:/login");
    await expect(getActingRole()).rejects.toThrow("redirect:/login");
    await expect(signedInEmail()).rejects.toThrow("redirect:/login");
    jar.set(ACTOR_COOKIE, "manager");
    await expect(getActingRole()).rejects.toThrow("redirect:/login");
    jar.set(SESSION_COOKIE, "junk");
    await expect(requireSession()).rejects.toThrow("redirect:/login");
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test", "another-secret-another-secret-another"));
    await expect(requireSession()).rejects.toThrow("redirect:/login");
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test", TEST_SECRET, Date.now() - 3 * 3_600_000));
    await expect(requireSession()).rejects.toThrow("redirect:/login");
  });

  it("loses a person who is taken off the list, and follows a role that changes", async () => {
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test"));
    useEnv({
      CLEARFILE_USERS: JSON.stringify(
        TEST_USERS.map((u) => (u.email === "pat@example.test" ? { ...u, role: "manager" } : u)),
      ),
    });
    expect(await getActingRole()).toBe("manager");
    useEnv({ CLEARFILE_USERS: JSON.stringify(TEST_USERS.slice(1)) });
    await expect(requireSession()).rejects.toThrow("redirect:/login");
  });

  it("refuses to switch who you act as", () => {
    expect(() => assertActAsAllowed()).toThrow("turned off while sign-in is on");
  });

  it("signs everyone out when the secret is rotated", async () => {
    jar.set(SESSION_COOKIE, cookieFor("pat@example.test"));
    useEnv({ SESSION_SECRET: "a-brand-new-secret-a-brand-new-secret-1" });
    await expect(requireSession()).rejects.toThrow("redirect:/login");
  });
});

describe("with sign-in not set up", () => {
  beforeEach(() => useEnv({ AUTH_MODE: "password" }));

  it("fails instead of falling back to the demo", async () => {
    jar.set(ACTOR_COOKIE, "manager");
    await expect(requireSession()).rejects.toThrow("Sign-in is not set up.");
    await expect(getActingRole()).rejects.toThrow("Sign-in is not set up.");
    expect(await currentSession()).toBeNull();
    expect(() => assertActAsAllowed()).toThrow();
    expect(actAsAvailable()).toBe(false);
  });
});
