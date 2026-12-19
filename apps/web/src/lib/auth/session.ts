import { createHmac, timingSafeEqual } from "node:crypto";
import { ACTING_ROLES, type ActingRole } from "../acting-user";
import { type AuthUser, findUser } from "./users";

export const SESSION_COOKIE = "clearfile-session";

const MINUTE = 60_000;
/** A session is never older than this, however busy the person is. */
export const ABSOLUTE_LIFETIME_MS = 12 * 60 * MINUTE;
/** A session with no activity for this long is over. */
export const IDLE_TIMEOUT_MS = 2 * 60 * MINUTE;
/** Activity extends the session at most this often, so a busy page does not re-sign every click. */
export const REFRESH_EVERY_MS = 5 * MINUTE;
/** A clock a little ahead of ours is tolerated. A cookie from the future is not. */
const CLOCK_SKEW_MS = MINUTE;

/** What the cookie carries. The role is only a hint: the current user list decides every request. */
export type SessionPayload = {
  email: string;
  role: ActingRole;
  name: string;
  /** When the person signed in. Never moves, so the absolute lifetime cannot be stretched. */
  issuedAt: number;
  /** When the cookie stops working unless activity extends it. */
  expiresAt: number;
};

const BASE64URL = /^[A-Za-z0-9_-]+$/;

const sign = (body: string, secret: string): Buffer =>
  createHmac("sha256", secret).update(body).digest();

/** `base64url(payload).base64url(HMAC-SHA256)`. There is no header, so there is no algorithm to confuse. */
export function signSession(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function toPayload(value: unknown): SessionPayload | null {
  if (typeof value !== "object" || value === null) return null;
  const { email, role, name, issuedAt, expiresAt } = value as Record<string, unknown>;
  const staffRole = ACTING_ROLES.find((known) => known === role);
  if (typeof email !== "string" || typeof name !== "string" || staffRole === undefined) return null;
  if (!isTime(issuedAt) || !isTime(expiresAt)) return null;
  return { email, role: staffRole, name, issuedAt, expiresAt };
}

/** The payload when the signature is right and the times allow it, otherwise null. */
export function verifySession(
  token: string | undefined,
  secret: string,
  now: number,
): SessionPayload | null {
  const parts = (token ?? "").split(".");
  const [body, signature] = parts;
  if (parts.length !== 2 || body === undefined || signature === undefined) return null;
  if (!BASE64URL.test(body) || !BASE64URL.test(signature)) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(body, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: SessionPayload | null;
  try {
    payload = toPayload(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
  } catch {
    return null;
  }
  if (payload === null) return null;
  const { issuedAt, expiresAt } = payload;
  const fromFuture = issuedAt > now + CLOCK_SKEW_MS;
  const tooLong = expiresAt - issuedAt > ABSOLUTE_LIFETIME_MS;
  const over = now >= expiresAt || now >= issuedAt + ABSOLUTE_LIFETIME_MS;
  return fromFuture || tooLong || over ? null : payload;
}

/** A new session for someone who just proved their password. */
export function startSession(
  user: Pick<AuthUser, "email" | "role" | "name">,
  now: number,
): SessionPayload {
  return {
    email: user.email,
    role: user.role,
    name: user.name,
    issuedAt: now,
    expiresAt: now + IDLE_TIMEOUT_MS,
  };
}

/** The same session pushed forward, or null when it was extended recently enough already. */
export function extendedSession(payload: SessionPayload, now: number): SessionPayload | null {
  const expiresAt = Math.min(now + IDLE_TIMEOUT_MS, payload.issuedAt + ABSOLUTE_LIFETIME_MS);
  return expiresAt - payload.expiresAt >= REFRESH_EVERY_MS ? { ...payload, expiresAt } : null;
}

/** Who is signed in, as the current user list sees them. */
export type Session = { email: string; name: string; role: ActingRole; payload: SessionPayload };

/**
 * A cookie turned into a person. The role and name come from the CURRENT entry for the email, never
 * from the cookie: a person who is removed from the list is out on their next request, and a
 * changed role applies at once.
 */
export function resolveSession(
  token: string | undefined,
  secret: string,
  users: readonly AuthUser[],
  now: number,
): Session | null {
  const payload = verifySession(token, secret, now);
  const user = payload === null ? undefined : findUser(users, payload.email);
  if (payload === null || user === undefined) return null;
  return { email: user.email, name: user.name, role: user.role, payload };
}

/**
 * The same, for a user list that has to be asked (people added in the app live in the database). A
 * person who is not found is out. A person whose record says sessions older than `validFrom` are
 * void (they were removed and added again, or changed their password) is out too.
 */
export async function resolveSessionWith(
  token: string | undefined,
  secret: string,
  lookup: (email: string) => Promise<AuthUser | undefined>,
  now: number,
): Promise<Session | null> {
  const payload = verifySession(token, secret, now);
  if (payload === null) return null;
  const user = await lookup(payload.email);
  if (user === undefined) return null;
  if (user.validFrom !== undefined && payload.issuedAt < user.validFrom) return null;
  return { email: user.email, name: user.name, role: user.role, payload };
}

export type CookieSettings = {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge: number;
};

/** Secure when the request came over https, and always in production. */
export const isSecure = (input: { nodeEnv: string | undefined; protocol: string | undefined }) =>
  input.nodeEnv === "production" || input.protocol?.replace(/:$/, "") === "https";

/** Secure when the request came over https (as the proxy says) and in production. */
export const secureCookieFor = (sent: { get(name: string): string | null }): boolean =>
  isSecure({
    nodeEnv: process.env.NODE_ENV,
    protocol: sent.get("x-forwarded-proto")?.split(",")[0]?.trim(),
  });

export function sessionCookieSettings(
  payload: SessionPayload,
  now: number,
  secure: boolean,
): CookieSettings {
  const maxAge = Math.max(0, Math.floor((payload.expiresAt - now) / 1000));
  return { httpOnly: true, sameSite: "lax", path: "/", secure, maxAge };
}
