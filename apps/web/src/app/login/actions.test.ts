import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { jar, setCalls, sent } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  setCalls: [] as Array<{ name: string; value: string; options: Record<string, unknown> }>,
  sent: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      jar.set(name, value);
      setCalls.push({ name, value, options });
    },
  }),
  headers: async () => ({ get: (name: string) => sent.get(name) ?? null }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

import { resetLoginThrottle } from "../../lib/auth/login";
import { SESSION_COOKIE, verifySession } from "../../lib/auth/session";
import { getWorkspace, resetRuntime } from "../../lib/runtime";
import { passwordEnv, TEST_PASSWORD, TEST_SECRET } from "../../lib/test-support/auth-fixtures";
import { loginAction, logoutAction } from "./actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const login = (values: Record<string, string>) =>
  loginAction(null, form({ email: "pat@example.test", password: TEST_PASSWORD, ...values }));
const auditActions = async () => {
  const rt = await getWorkspace();
  return rt.ctx.audit.list(rt.ctx.tenantId).map((event) => event.action);
};

beforeEach(() => {
  jar.clear();
  setCalls.length = 0;
  sent.clear();
  resetLoginThrottle();
  resetRuntime();
  for (const [name, value] of Object.entries(passwordEnv())) vi.stubEnv(name, value);
});
afterEach(() => vi.unstubAllEnvs());

describe("loginAction", () => {
  it("sets a signed, HttpOnly, SameSite=Lax session cookie and goes home", async () => {
    await expect(login({})).rejects.toThrow("redirect:/");
    const [set] = setCalls;
    expect(set?.name).toBe(SESSION_COOKIE);
    expect(set?.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7200,
    });
    expect(verifySession(set?.value, TEST_SECRET, Date.now())).toMatchObject({
      email: "pat@example.test",
      role: "processor",
    });
    expect(await auditActions()).toContain("auth.signed-in");
  });

  it("goes to the page asked for, but never off the site", async () => {
    await expect(login({ next: "/files/file-123-maple" })).rejects.toThrow(
      "redirect:/files/file-123-maple",
    );
    for (const next of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/login",
    ]) {
      await expect(login({ next })).rejects.toThrow("redirect:/");
    }
  });

  it("marks the cookie Secure behind an https proxy and in production only", async () => {
    await expect(login({})).rejects.toThrow();
    expect(setCalls.at(-1)?.options.secure).toBe(false);
    sent.set("x-forwarded-proto", "https, http");
    await expect(login({})).rejects.toThrow();
    expect(setCalls.at(-1)?.options.secure).toBe(true);
    sent.clear();
    vi.stubEnv("NODE_ENV", "production");
    await expect(login({})).rejects.toThrow();
    expect(setCalls.at(-1)?.options.secure).toBe(true);
  });

  it("gives one generic answer for a wrong password and an unknown email, and sets no cookie", async () => {
    const wrong = await login({ password: "not the password" });
    const unknown = await login({ email: "nobody@example.test" });
    expect(wrong).toEqual({
      message: "That email and password did not match.",
      email: "pat@example.test",
    });
    expect(unknown?.message).toBe(wrong?.message);
    expect(setCalls).toEqual([]);
  });

  it("handles missing fields as a failed sign-in", async () => {
    expect((await loginAction(null, new FormData()))?.message).toBe(
      "That email and password did not match.",
    );
    const file = new FormData();
    file.set("email", new File(["x"], "x.txt"));
    expect((await loginAction(null, file))?.email).toBe("");
  });

  it("blocks after five failures for an email, whether or not it exists, with the same words", async () => {
    for (const email of ["pat@example.test", "nobody@example.test"]) {
      for (let i = 0; i < 5; i += 1) await login({ email, password: "wrong" });
      const blocked = await login({ email, password: TEST_PASSWORD });
      expect(blocked?.message).toBe("Too many attempts. Try again in a few minutes.");
    }
    expect(setCalls).toEqual([]);
  });

  it("counts failures against the address from a trusted proxy", async () => {
    vi.stubEnv("TRUST_PROXY", "1");
    sent.set("x-forwarded-for", "6.6.6.6, 203.0.113.9");
    for (let i = 0; i < 5; i += 1) await login({ email: `u${i}@example.test`, password: "wrong" });
    expect((await login({}))?.message).toBe("Too many attempts. Try again in a few minutes.");
    sent.set("x-forwarded-for", "203.0.113.10");
    await expect(login({})).rejects.toThrow("redirect:/");
  });

  it("ignores X-Forwarded-For when no proxy is trusted", async () => {
    sent.set("x-forwarded-for", "203.0.113.9");
    for (let i = 0; i < 5; i += 1) await login({ email: `u${i}@example.test`, password: "wrong" });
    await expect(login({})).rejects.toThrow("redirect:/");
  });

  it("writes failures to the audit trail without the typed email or password", async () => {
    await login({ email: "stranger@example.test", password: "typed-secret-value" });
    const rt = await getWorkspace();
    const failed = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "auth.sign-in-failed");
    expect(failed).toHaveLength(1);
    expect(JSON.stringify(failed)).not.toMatch(/stranger|typed-secret-value/);
  });

  it("keeps only the first 320 characters of a field", async () => {
    const result = await login({ email: `${"a".repeat(400)}@example.test` });
    expect(result?.email).toHaveLength(320);
  });

  it("goes home when sign-in is off, and says so when it is not set up", async () => {
    vi.stubEnv("AUTH_MODE", undefined);
    await expect(login({})).rejects.toThrow("redirect:/");
    expect(setCalls).toEqual([]);
    vi.stubEnv("AUTH_MODE", "password");
    vi.stubEnv("SESSION_SECRET", "short");
    expect(await login({})).toEqual({
      message: "Sign-in is not set up.",
      email: "pat@example.test",
    });
    expect(setCalls).toEqual([]);
  });
});

describe("logoutAction", () => {
  it("clears the session cookie, records the sign-out and goes to /login", async () => {
    await expect(login({})).rejects.toThrow();
    setCalls.length = 0;
    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(setCalls[0]).toMatchObject({
      name: SESSION_COOKIE,
      value: "",
      options: { maxAge: 0, httpOnly: true, path: "/" },
    });
    expect(await auditActions()).toContain("auth.signed-out");
  });

  it("clears the cookie even when the session is already gone, without a record", async () => {
    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(setCalls[0]).toMatchObject({ name: SESSION_COOKIE, value: "" });
    expect(await auditActions()).not.toContain("auth.signed-out");
  });

  it("does nothing when sign-in is off", async () => {
    vi.stubEnv("AUTH_MODE", undefined);
    await expect(logoutAction()).rejects.toThrow("redirect:/");
    expect(setCalls).toEqual([]);
  });
});
