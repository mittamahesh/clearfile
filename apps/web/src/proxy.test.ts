import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTOR_COOKIE } from "./lib/acting-user";
import { SESSION_COOKIE, signSession, startSession } from "./lib/auth/session";
import { parseUsers } from "./lib/auth/users";
import { passwordEnv, TEST_SECRET, TEST_USERS } from "./lib/test-support/auth-fixtures";
import { config, proxy } from "./proxy";

const ORIGIN = "http://localhost:3102";
const users = parseUsers(JSON.stringify(TEST_USERS));
const pat = users[0];
if (pat === undefined) throw new Error("fixture");

const cookieAt = (when: number, secret = TEST_SECRET) =>
  signSession(startSession(pat, when), secret);
const call = (
  path: string,
  init: { method?: string; headers?: Record<string, string>; cookie?: string } = {},
) =>
  proxy(
    new NextRequest(`${ORIGIN}${path}`, {
      method: init.method ?? "GET",
      headers: {
        accept: "text/html,application/xhtml+xml",
        ...(init.cookie === undefined ? {} : { cookie: init.cookie }),
        ...init.headers,
      },
    }),
  );
const isPassThrough = (response: Response) => response.headers.get("x-middleware-next") === "1";

beforeEach(() => vi.stubEnv("AUTH_MODE", undefined));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("with sign-in off", () => {
  it("does nothing at all: no redirect, no extra headers", async () => {
    for (const path of ["/", "/files/x", "/login", "/status/t", "/api/health"]) {
      const response = await call(path, { cookie: `${ACTOR_COOKIE}=manager` });
      expect(isPassThrough(response), path).toBe(true);
      expect(response.headers.get("x-frame-options")).toBeNull();
      expect(response.headers.get("cache-control")).toBeNull();
    }
  });
});

describe("with sign-in on", () => {
  beforeEach(() => {
    for (const [name, value] of Object.entries(passwordEnv())) vi.stubEnv(name, value);
  });

  it("redirects a page request with no session to /login, remembering the place", async () => {
    const response = await call("/files/file-123-maple?doc=d1");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `${ORIGIN}/login?next=%2Ffiles%2Ffile-123-maple%3Fdoc%3Dd1`,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });

  it("redirects the framework's background page fetch too", async () => {
    const response = await call("/money", { headers: { accept: "text/x-component", rsc: "1" } });
    expect(response.status).toBe(307);
  });

  it("answers 401 to an action post and to an API-style request, without a session", async () => {
    const action = await call("/files/file-123-maple", {
      method: "POST",
      headers: { "next-action": "abc", accept: "text/x-component" },
    });
    expect(action.status).toBe(401);
    expect(await action.text()).toBe("Sign in to continue.");
    expect(action.headers.get("content-type")).toContain("text/plain");
    expect((await call("/api/other", { headers: { accept: "application/json" } })).status).toBe(
      401,
    );
  });

  it("ignores the Act as cookie: it is not a way in", async () => {
    expect((await call("/", { cookie: `${ACTOR_COOKIE}=manager` })).status).toBe(307);
  });

  it("rejects a forged, wrong-secret, expired or removed-person session", async () => {
    const now = Date.now();
    const bad = [
      "forged.value",
      cookieAt(now, "another-secret-another-secret-another"),
      cookieAt(now - 3 * 3_600_000),
    ];
    for (const value of bad) {
      expect((await call("/", { cookie: `${SESSION_COOKIE}=${value}` })).status).toBe(307);
    }
    vi.stubEnv("CLEARFILE_USERS", JSON.stringify(TEST_USERS.slice(1)));
    expect((await call("/", { cookie: `${SESSION_COOKIE}=${cookieAt(now)}` })).status).toBe(307);
  });

  it("lets the open paths through with no session", async () => {
    for (const path of [
      "/login",
      "/login?next=%2Ffiles",
      "/api/health",
      "/status/some-signed-token",
    ]) {
      expect(isPassThrough(await call(path)), path).toBe(true);
    }
    expect(
      isPassThrough(
        await call("/status/some-signed-token", { method: "POST", headers: { accept: "*/*" } }),
      ),
    ).toBe(true);
  });

  it("lets a signed-in person through, with private-page headers", async () => {
    const response = await call("/files/x", {
      cookie: `${SESSION_COOKIE}=${cookieAt(Date.now())}`,
    });
    expect(isPassThrough(response)).toBe(true);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  it("puts the same headers on the login page, but leaves a client link's referrer rule alone", async () => {
    const login = await call("/login");
    expect(login.headers.get("cache-control")).toBe("no-store");
    expect(login.headers.get("x-frame-options")).toBe("DENY");
    const status = await call("/status/some-signed-token");
    expect(status.headers.get("referrer-policy")).toBeNull();
    expect(status.headers.get("cache-control")).toBeNull();
    expect(status.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("does not set a new cookie when the session was extended a moment ago", async () => {
    const response = await call("/", { cookie: `${SESSION_COOKIE}=${cookieAt(Date.now())}` });
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("extends the session of an active person after five minutes, keeping the sign-in time", async () => {
    const start = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(start + 6 * 60_000);
    const response = await call("/", { cookie: `${SESSION_COOKIE}=${cookieAt(start)}` });
    const cookie = response.cookies.get(SESSION_COOKIE);
    expect(cookie).toBeDefined();
    const set = response.headers.get("set-cookie") ?? "";
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=lax");
    expect(set).toContain("Path=/");
    const payload = JSON.parse(
      Buffer.from((cookie?.value ?? "").split(".")[0] ?? "", "base64url").toString(),
    );
    expect(payload.issuedAt).toBe(start);
    expect(payload.expiresAt).toBe(start + 6 * 60_000 + 2 * 3_600_000);
  });

  it("does not extend the session on a server action, which may set a new cookie of its own", async () => {
    const start = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(start + 6 * 60_000);
    const response = await call("/settings", {
      method: "POST",
      cookie: `${SESSION_COOKIE}=${cookieAt(start)}`,
      headers: { "next-action": "abc123", accept: "text/x-component" },
    });
    expect(isPassThrough(response)).toBe(true);
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("marks the extended cookie Secure over https, and in production", async () => {
    const start = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(start + 6 * 60_000);
    const cookie = `${SESSION_COOKIE}=${cookieAt(start)}`;
    const proto = await call("/", { cookie, headers: { "x-forwarded-proto": "https, http" } });
    expect(proto.headers.get("set-cookie")).toContain("Secure");
    const plain = await call("/", { cookie });
    expect(plain.headers.get("set-cookie")).not.toContain("Secure");
    vi.stubEnv("NODE_ENV", "production");
    expect((await call("/", { cookie })).headers.get("set-cookie")).toContain("Secure");
  });

  it("does not extend the session of someone it turned away", async () => {
    const response = await call("/files", { cookie: `${SESSION_COOKIE}=junk` });
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});

describe("with sign-in not set up", () => {
  beforeEach(() => vi.stubEnv("AUTH_MODE", "password"));

  it("answers 503 with a plain sentence to every page and action", async () => {
    for (const [path, method] of [
      ["/", "GET"],
      ["/login", "GET"],
      ["/status/t", "GET"],
      ["/files/x", "POST"],
    ] as const) {
      const response = await call(path, { method });
      expect(response.status, path).toBe(503);
      expect(await response.text()).toBe("Sign-in is not set up.");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("still lets the health check say the process is up", async () => {
    expect(isPassThrough(await call("/api/health"))).toBe(true);
  });
});

describe("the matcher", () => {
  it("skips only the framework's built files and the tab icons, never a path with a dot", () => {
    const [pattern] = config.matcher;
    const regex = new RegExp(`^${pattern}$`);
    for (const path of [
      "/",
      "/files/x",
      "/files/x.png",
      "/login",
      "/api/health",
      "/_next/data/x.json",
      "/status/t",
      "/icon.svgx",
      "/icon.svg/x",
    ]) {
      expect(regex.test(path), path).toBe(true);
    }
    for (const path of [
      "/_next/static/chunks/a.js",
      "/_next/image",
      "/favicon.ico",
      "/icon.svg",
      "/apple-icon.png",
    ]) {
      expect(regex.test(path), path).toBe(false);
    }
  });
});

describe("a live workspace that cannot start", () => {
  const stub = (values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  };

  it("answers every page and action with a plain 503 and never falls back to the demo", async () => {
    stub({ WORKSPACE_MODE: "live", ...passwordEnv() });
    for (const path of ["/", "/login", "/files/x", "/status/t"]) {
      const response = await call(path);
      expect(response.status, path).toBe(503);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).toContain("Live mode is on but the database is not set up.");
    }
    expect((await call("/", { method: "POST" })).status).toBe(503);
  });

  it("never repeats a setting, even a bad one", async () => {
    stub({
      WORKSPACE_MODE: "live",
      ...passwordEnv(),
      DATABASE_URL: "mysql://user:hunter2@x.test/db",
    });
    const text = await (await call("/")).text();
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("mysql");
  });

  it("still lets the health check through, which says why in a word", async () => {
    stub({ WORKSPACE_MODE: "live", ...passwordEnv() });
    expect(isPassThrough(await call("/api/health"))).toBe(true);
  });

  it("is a 503 when live is asked for with sign-in off, or with a mode it does not know", async () => {
    stub({ WORKSPACE_MODE: "live", DATABASE_URL: "postgres://u:p@db.synthetic.test/db" });
    expect((await call("/")).status).toBe(503);
    expect(await (await call("/")).text()).toContain("sign-in is not turned on");
    vi.stubEnv("WORKSPACE_MODE", "lvie");
    expect((await call("/")).status).toBe(503);
  });

  it("goes on as usual once the database address is set", async () => {
    stub({
      WORKSPACE_MODE: "live",
      ...passwordEnv(),
      DATABASE_URL: "postgres://u:p@db.synthetic.test/db",
    });
    expect((await call("/login")).status).toBe(200);
  });
});
