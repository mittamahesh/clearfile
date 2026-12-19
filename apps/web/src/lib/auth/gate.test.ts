import { describe, expect, it } from "vitest";
import type { AuthConfig } from "./config";
import {
  type AccessRequest,
  decideAccess,
  isOpenPath,
  isPageRequest,
  loginUrl,
  securityHeaders,
} from "./gate";

const OFF: AuthConfig = { mode: "off" };
const CLOSED: AuthConfig = { mode: "closed" };
const ON: AuthConfig = { mode: "password", secret: "s".repeat(40), users: [] };

const request = (overrides: Partial<AccessRequest> = {}): AccessRequest => {
  const pathname = overrides.pathname ?? "/";
  return {
    pathname,
    pathAndQuery: pathname,
    method: "GET",
    wantsPage: true,
    signedIn: false,
    ...overrides,
  };
};

const PUBLIC_PATHS = [
  "/login",
  "/api/health",
  "/status/abc.def_ghi",
  "/_next/static/chunks/a.js",
  "/favicon.ico",
  "/icon.svg",
  "/apple-icon.png",
];
const PRIVATE_PATHS = [
  "/",
  "/files",
  "/files/file-123-maple",
  "/files/x.png",
  "/money",
  "/settings",
  "/inbox",
  "/api",
  "/api/health/more",
  "/api/other",
  "/status",
  "/status/",
  "/status/a/b",
  "/login/extra",
  "/Login",
  "/_next/data/x.json",
  "/_next/image/x",
];

describe("with sign-in off", () => {
  it("lets everything through, as the local demo always did", () => {
    for (const pathname of [...PUBLIC_PATHS, ...PRIVATE_PATHS]) {
      expect(decideAccess(OFF, request({ pathname }))).toEqual({ kind: "allow" });
    }
  });
});

describe("with sign-in on", () => {
  it("lets a person who is not signed in reach only the open paths", () => {
    for (const pathname of PUBLIC_PATHS) {
      expect(decideAccess(ON, request({ pathname })), pathname).toEqual({ kind: "allow" });
    }
  });

  it("sends a page request for anything else to /login, remembering where it was going", () => {
    expect(
      decideAccess(ON, request({ pathname: "/files/f1", pathAndQuery: "/files/f1?doc=d#x" })),
    ).toEqual({
      kind: "redirect",
      to: "/login?next=%2Ffiles%2Ff1%3Fdoc%3Dd",
    });
    expect(decideAccess(ON, request({ pathname: "/", pathAndQuery: "/" }))).toEqual({
      kind: "redirect",
      to: "/login",
    });
    for (const pathname of PRIVATE_PATHS) {
      expect(decideAccess(ON, request({ pathname })).kind, pathname).toBe("redirect");
    }
  });

  it("answers 401 to anything that is not a page request: actions, API calls", () => {
    for (const pathname of PRIVATE_PATHS) {
      expect(
        decideAccess(ON, request({ pathname, method: "POST", wantsPage: false })),
        pathname,
      ).toEqual({
        kind: "unauthorized",
      });
    }
    expect(decideAccess(ON, request({ pathname: "/api/other", wantsPage: false })).kind).toBe(
      "unauthorized",
    );
  });

  it("never builds a redirect that leaves the site", () => {
    for (const bad of ["//evil.example/x", "/\\evil.example", "/%2F%2Fevil.example"]) {
      const decision = decideAccess(ON, request({ pathname: "/files", pathAndQuery: bad }));
      expect(decision).toEqual({ kind: "redirect", to: "/login" });
    }
  });

  it("lets a signed-in person through everywhere", () => {
    for (const pathname of [...PUBLIC_PATHS, ...PRIVATE_PATHS]) {
      expect(decideAccess(ON, request({ pathname, signedIn: true })), pathname).toEqual({
        kind: "allow",
      });
    }
  });

  it("keeps the client status link open to someone who is not signed in", () => {
    expect(decideAccess(ON, request({ pathname: "/status/signed-token-value" })).kind).toBe(
      "allow",
    );
    expect(
      decideAccess(
        ON,
        request({ pathname: "/status/signed-token-value", method: "POST", wantsPage: false }),
      ).kind,
    ).toBe("allow");
  });
});

describe("with sign-in not set up", () => {
  it("answers 503 to everything except the health check", () => {
    for (const pathname of [...PRIVATE_PATHS, "/login", "/status/token", "/_next/static/a.js"]) {
      expect(decideAccess(CLOSED, request({ pathname, signedIn: true })), pathname).toEqual({
        kind: "unavailable",
      });
    }
    expect(decideAccess(CLOSED, request({ pathname: "/api/health" })).kind).toBe("allow");
  });
});

describe("isOpenPath", () => {
  it("matches only the exact open paths", () => {
    expect(isOpenPath("/login")).toBe(true);
    expect(isOpenPath("/status/t")).toBe(true);
    expect(isOpenPath("/status/t/x")).toBe(false);
    expect(isOpenPath("/loginx")).toBe(false);
    expect(isOpenPath("/api/health.json")).toBe(false);
  });
});

describe("isPageRequest", () => {
  it("is a GET or HEAD that wants HTML or is the framework's page fetch", () => {
    expect(isPageRequest("GET", "text/html,application/xhtml+xml", null)).toBe(true);
    expect(isPageRequest("HEAD", "text/html", null)).toBe(true);
    expect(isPageRequest("GET", "*/*", "1")).toBe(true);
    expect(isPageRequest("GET", null, "1")).toBe(true);
    expect(isPageRequest("GET", "application/json", null)).toBe(false);
    expect(isPageRequest("GET", null, null)).toBe(false);
    expect(isPageRequest("POST", "text/html", null)).toBe(false);
    expect(isPageRequest("POST", "text/x-component", "1")).toBe(false);
  });
});

describe("loginUrl", () => {
  it("is plain /login for home or an unsafe path", () => {
    expect(loginUrl("/")).toBe("/login");
    expect(loginUrl("https://evil.example")).toBe("/login");
    expect(loginUrl("/login?x=1")).toBe("/login");
  });
});

describe("securityHeaders", () => {
  const names = (list: Array<[string, string]>) => Object.fromEntries(list);

  it("always sets nosniff, a permissions policy and a referrer policy", () => {
    expect(names(securityHeaders({ private: false, clientLink: false }))).toEqual({
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "same-origin",
    });
  });

  it("denies framing and caching for private pages", () => {
    expect(names(securityHeaders({ private: true, clientLink: false }))).toMatchObject({
      "X-Frame-Options": "DENY",
      "Cache-Control": "no-store",
    });
  });

  it("leaves the referrer rule of a client link to the page", () => {
    expect(names(securityHeaders({ private: false, clientLink: true }))).not.toHaveProperty(
      "Referrer-Policy",
    );
  });
});
