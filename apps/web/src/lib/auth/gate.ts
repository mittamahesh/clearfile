import type { AuthConfig } from "./config";
import { HOME, safeNextPath } from "./next-path";

export type AccessDecision =
  | { kind: "allow" }
  | { kind: "redirect"; to: string }
  | { kind: "unauthorized" }
  | { kind: "unavailable" };

export type AccessRequest = {
  /** The path only, as the framework sees it (no query). */
  pathname: string;
  /** The path with its query, for `?next=`. */
  pathAndQuery: string;
  method: string;
  /** True for a browser asking for a page (or the framework asking for one in the background). */
  wantsPage: boolean;
  /** True when the cookie is present, signed right and names someone still on the list. */
  signedIn: boolean;
};

/** What a person who is not signed in may reach: the sign-in page and the health check. */
const OPEN_PATHS = new Set(["/login", "/api/health"]);
/** `/status/<token>`: the signed, read-only link a client opens. It never needs a session. */
const CLIENT_STATUS = /^\/status\/[^/]+$/;
/** Built files the framework serves itself. The matcher already skips most of these. */
const FRAMEWORK_FILES =
  /^\/(_next\/static\/|_next\/image$|favicon\.ico$|icon\.svg$|apple-icon\.png$)/;

export const isOpenPath = (pathname: string): boolean =>
  OPEN_PATHS.has(pathname) || CLIENT_STATUS.test(pathname) || FRAMEWORK_FILES.test(pathname);

/** A page request is a GET or HEAD that wants HTML, or the framework's background page fetch. */
export function isPageRequest(method: string, accept: string | null, rsc: string | null): boolean {
  const reads = method === "GET" || method === "HEAD";
  return reads && (rsc !== null || (accept ?? "").includes("text/html"));
}

/**
 * The whole gate, as a pure function of the mode and the request.
 *
 * - `off`: everything is allowed, as in the local demo.
 * - `closed`: sign-in is not set up. Everything answers 503, except the health check, which only
 *   says the process is up.
 * - `password`: the open paths are allowed; every other path needs a signed-in person. A page
 *   request goes to /login (with a safe `next`), anything else (an action, an API call, a data
 *   fetch) gets 401.  (The sign-in page itself sends a signed-in person on.)
 */
export function decideAccess(config: AuthConfig, request: AccessRequest): AccessDecision {
  if (config.mode === "off") return { kind: "allow" };
  if (request.pathname === "/api/health") return { kind: "allow" };
  if (config.mode === "closed") return { kind: "unavailable" };
  if (isOpenPath(request.pathname)) return { kind: "allow" };
  if (request.signedIn) return { kind: "allow" };
  if (!request.wantsPage) return { kind: "unauthorized" };
  return { kind: "redirect", to: loginUrl(request.pathAndQuery) };
}

/** `/login`, remembering where the person was going when that is somewhere worth returning to. */
export function loginUrl(pathAndQuery: string): string {
  const next = safeNextPath(pathAndQuery);
  return next === HOME ? "/login" : `/login?next=${encodeURIComponent(next)}`;
}

/** Headers for every response the gate lets through. Cache and framing rules only for private pages. */
export function securityHeaders(options: {
  private: boolean;
  clientLink: boolean;
}): Array<[string, string]> {
  const headers: Array<[string, string]> = [
    ["X-Content-Type-Options", "nosniff"],
    ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ];
  // A client link sets its own, stricter referrer rule (no referrer at all).
  if (!options.clientLink) headers.push(["Referrer-Policy", "same-origin"]);
  if (options.private) {
    headers.push(["X-Frame-Options", "DENY"], ["Cache-Control", "no-store"]);
  }
  return headers;
}
