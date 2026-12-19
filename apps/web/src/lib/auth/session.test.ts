import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEST_SECRET, TEST_USERS } from "../test-support/auth-fixtures";
import {
  ABSOLUTE_LIFETIME_MS,
  extendedSession,
  IDLE_TIMEOUT_MS,
  isSecure,
  REFRESH_EVERY_MS,
  resolveSession,
  resolveSessionWith,
  type SessionPayload,
  secureCookieFor,
  sessionCookieSettings,
  signSession,
  startSession,
  verifySession,
} from "./session";
import { parseUsers } from "./users";

const NOW = Date.UTC(2026, 11, 19, 9, 0, 0);
const MINUTE = 60_000;
const users = parseUsers(JSON.stringify(TEST_USERS));
const pat = users[0];
if (pat === undefined) throw new Error("fixture");
const fresh = startSession(pat, NOW);
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (body: string, secret = TEST_SECRET) =>
  createHmac("sha256", secret).update(body).digest("base64url");
/** A correctly signed cookie for any payload, to test what is checked after the signature. */
const signed = (payload: unknown) => {
  const body = b64(payload);
  return `${body}.${sign(body)}`;
};

describe("signSession and verifySession", () => {
  it("round-trips a session", () => {
    const token = signSession(fresh, TEST_SECRET);
    expect(token.split(".")).toHaveLength(2);
    expect(verifySession(token, TEST_SECRET, NOW + MINUTE)).toEqual(fresh);
  });

  it("rejects a payload that was changed, with the old signature kept", () => {
    const [, signature] = signSession(fresh, TEST_SECRET).split(".");
    const forged = b64({ ...fresh, role: "manager" });
    expect(verifySession(`${forged}.${signature}`, TEST_SECRET, NOW)).toBeNull();
  });

  it("rejects a signature that was changed", () => {
    const [body, signature] = signSession(fresh, TEST_SECRET).split(".");
    const flipped = `${signature?.startsWith("A") ? "B" : "A"}${signature?.slice(1)}`;
    expect(verifySession(`${body}.${flipped}`, TEST_SECRET, NOW)).toBeNull();
    expect(verifySession(`${body}.${signature?.slice(0, -2)}`, TEST_SECRET, NOW)).toBeNull();
    expect(verifySession(`${body}.`, TEST_SECRET, NOW)).toBeNull();
  });

  it("rejects a cookie signed with another secret, so rotating the secret signs everyone out", () => {
    const token = signSession(fresh, "another-secret-another-secret-another");
    expect(verifySession(token, TEST_SECRET, NOW)).toBeNull();
  });

  it("rejects anything that is not exactly body.signature", () => {
    const token = signSession(fresh, TEST_SECRET);
    for (const bad of [
      undefined,
      "",
      ".",
      "abc",
      `${token}.extra`,
      `.${token.split(".")[1]}`,
      "a b.c d",
      "a+b.c/d",
    ]) {
      expect(verifySession(bad, TEST_SECRET, NOW)).toBeNull();
    }
  });

  it("is not fooled by a token that names an algorithm", () => {
    const header = b64({ alg: "none", typ: "JWT" });
    const body = b64(fresh);
    expect(verifySession(`${header}.${body}.`, TEST_SECRET, NOW)).toBeNull();
    expect(
      verifySession(`${header}.${body}.${sign(`${header}.${body}`)}`, TEST_SECRET, NOW),
    ).toBeNull();
    expect(verifySession(`${body}.`, TEST_SECRET, NOW)).toBeNull();
    // A JWT-style HS256 signature over the same body is also not accepted: the signed text differs.
    const hs256 = createHmac("sha256", TEST_SECRET).update(`${header}.${body}`).digest("base64url");
    expect(verifySession(`${body}.${hs256}`, TEST_SECRET, NOW)).toBeNull();
  });

  it("rejects a signed body that is not a session", () => {
    const notJson = Buffer.from("not json").toString("base64url");
    expect(verifySession(`${notJson}.${sign(notJson)}`, TEST_SECRET, NOW)).toBeNull();
    for (const payload of [
      null,
      "text",
      42,
      { ...fresh, role: "client" },
      { ...fresh, role: "admin" },
      { ...fresh, email: 7 },
      { ...fresh, name: 7 },
      { ...fresh, issuedAt: "now" },
      { ...fresh, expiresAt: Number.NaN },
      { ...fresh, expiresAt: undefined },
    ]) {
      expect(verifySession(signed(payload), TEST_SECRET, NOW)).toBeNull();
    }
  });

  it("rejects an expired session and one past its absolute lifetime", () => {
    const token = signSession(fresh, TEST_SECRET);
    expect(verifySession(token, TEST_SECRET, NOW + IDLE_TIMEOUT_MS - 1)).not.toBeNull();
    expect(verifySession(token, TEST_SECRET, NOW + IDLE_TIMEOUT_MS)).toBeNull();
    const kept = { ...fresh, expiresAt: NOW + ABSOLUTE_LIFETIME_MS };
    expect(
      verifySession(signSession(kept, TEST_SECRET), TEST_SECRET, NOW + ABSOLUTE_LIFETIME_MS - 1),
    ).not.toBeNull();
    expect(
      verifySession(signSession(kept, TEST_SECRET), TEST_SECRET, NOW + ABSOLUTE_LIFETIME_MS),
    ).toBeNull();
  });

  it("rejects a session that claims more than 12 hours, or was issued in the future", () => {
    const stretched = { ...fresh, expiresAt: NOW + ABSOLUTE_LIFETIME_MS + 1 };
    expect(verifySession(signSession(stretched, TEST_SECRET), TEST_SECRET, NOW)).toBeNull();
    const future = { ...fresh, issuedAt: NOW + 5 * MINUTE, expiresAt: NOW + 6 * MINUTE };
    expect(verifySession(signSession(future, TEST_SECRET), TEST_SECRET, NOW)).toBeNull();
    const slightlyAhead = { ...fresh, issuedAt: NOW + 30_000, expiresAt: NOW + IDLE_TIMEOUT_MS };
    expect(verifySession(signSession(slightlyAhead, TEST_SECRET), TEST_SECRET, NOW)).not.toBeNull();
  });
});

describe("the idle timeout", () => {
  it("starts at two hours", () => {
    expect(fresh).toMatchObject({ issuedAt: NOW, expiresAt: NOW + 2 * 60 * MINUTE });
  });

  it("extends only when five minutes have passed since the last extension", () => {
    expect(extendedSession(fresh, NOW + REFRESH_EVERY_MS - 1)).toBeNull();
    const later = extendedSession(fresh, NOW + REFRESH_EVERY_MS);
    expect(later).toEqual({ ...fresh, expiresAt: NOW + REFRESH_EVERY_MS + IDLE_TIMEOUT_MS });
  });

  it("never moves the sign-in time, and never goes past 12 hours from it", () => {
    let session: SessionPayload = fresh;
    for (let minute = 5; minute <= 12 * 60; minute += 5) {
      session = extendedSession(session, NOW + minute * MINUTE) ?? session;
    }
    expect(session.issuedAt).toBe(NOW);
    expect(session.expiresAt).toBe(NOW + ABSOLUTE_LIFETIME_MS);
    expect(extendedSession(session, NOW + ABSOLUTE_LIFETIME_MS - MINUTE)).toBeNull();
    const token = signSession(session, TEST_SECRET);
    expect(verifySession(token, TEST_SECRET, NOW + ABSOLUTE_LIFETIME_MS - 1)).not.toBeNull();
    expect(verifySession(token, TEST_SECRET, NOW + ABSOLUTE_LIFETIME_MS)).toBeNull();
  });

  it("a session left alone for two hours ends, even though it could have been extended", () => {
    const token = signSession(fresh, TEST_SECRET);
    expect(verifySession(token, TEST_SECRET, NOW + IDLE_TIMEOUT_MS + MINUTE)).toBeNull();
  });
});

describe("resolveSession", () => {
  const token = signSession(fresh, TEST_SECRET);

  it("turns a good cookie into the person on the current list", () => {
    expect(resolveSession(token, TEST_SECRET, users, NOW)).toMatchObject({
      email: "pat@example.test",
      name: "Pat Example",
      role: "processor",
    });
  });

  it("takes the role and name from the current entry, not from the cookie", () => {
    const promoted = users.map((u) =>
      u.email === "pat@example.test" ? { ...u, role: "manager" as const, name: "Pat Chief" } : u,
    );
    expect(resolveSession(token, TEST_SECRET, promoted, NOW)).toMatchObject({
      role: "manager",
      name: "Pat Chief",
    });
  });

  it("loses access at once when the person is removed from the list", () => {
    expect(resolveSession(token, TEST_SECRET, users.slice(1), NOW)).toBeNull();
  });

  it("ignores a cookie that claims a higher role", () => {
    const forged = signSession({ ...fresh, role: "manager" }, TEST_SECRET);
    expect(resolveSession(forged, TEST_SECRET, users, NOW)?.role).toBe("processor");
  });

  it("is null for a bad cookie or none", () => {
    expect(resolveSession(undefined, TEST_SECRET, users, NOW)).toBeNull();
    expect(resolveSession("junk", TEST_SECRET, users, NOW)).toBeNull();
  });
});

describe("the cookie settings", () => {
  it("are HttpOnly, SameSite=Lax, Path=/ and last until the session ends", () => {
    expect(sessionCookieSettings(fresh, NOW, false)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: 7200,
    });
    expect(sessionCookieSettings(fresh, NOW + 3 * 60 * MINUTE, true)).toMatchObject({
      maxAge: 0,
      secure: true,
    });
  });

  it("are Secure over https and always in production", () => {
    expect(isSecure({ nodeEnv: "production", protocol: "http:" })).toBe(true);
    expect(isSecure({ nodeEnv: "development", protocol: "https:" })).toBe(true);
    expect(isSecure({ nodeEnv: "development", protocol: "https" })).toBe(true);
    expect(isSecure({ nodeEnv: "development", protocol: "http:" })).toBe(false);
    expect(isSecure({ nodeEnv: undefined, protocol: undefined })).toBe(false);
  });
});

describe("resolveSessionWith", () => {
  const lookupIn = (list: typeof users) => async (email: string) =>
    list.find((user) => user.email === email);

  it("turns a cookie into the person the lookup finds, with their current role", async () => {
    const token = signSession(fresh, TEST_SECRET);
    const promoted = users.map((user) =>
      user === pat ? { ...user, role: "manager" as const } : user,
    );
    expect(await resolveSessionWith(token, TEST_SECRET, lookupIn(promoted), NOW)).toMatchObject({
      email: "pat@example.test",
      role: "manager",
      payload: fresh,
    });
  });

  it("is nobody for a bad cookie, a person who is not found, or a lookup that says so", async () => {
    const token = signSession(fresh, TEST_SECRET);
    expect(await resolveSessionWith(undefined, TEST_SECRET, lookupIn(users), NOW)).toBeNull();
    expect(await resolveSessionWith("junk", TEST_SECRET, lookupIn(users), NOW)).toBeNull();
    expect(
      await resolveSessionWith(
        token,
        "another-secret-another-secret-0123456789",
        lookupIn(users),
        NOW,
      ),
    ).toBeNull();
    expect(await resolveSessionWith(token, TEST_SECRET, lookupIn(users.slice(1)), NOW)).toBeNull();
  });

  it("does not ask the lookup about a cookie that is not valid", async () => {
    let asked = 0;
    const counting = async (email: string) => {
      asked += 1;
      return users.find((user) => user.email === email);
    };
    await resolveSessionWith("junk", TEST_SECRET, counting, NOW);
    expect(asked).toBe(0);
  });

  it("refuses a session that signed in before the person's record says sessions count from", async () => {
    const token = signSession(fresh, TEST_SECRET);
    const record = (validFrom: number) => async () => ({ ...pat, validFrom });
    expect(await resolveSessionWith(token, TEST_SECRET, record(NOW + 1), NOW)).toBeNull();
    expect((await resolveSessionWith(token, TEST_SECRET, record(NOW), NOW))?.email).toBe(
      "pat@example.test",
    );
    expect(await resolveSessionWith(token, TEST_SECRET, record(NOW - 1), NOW)).not.toBeNull();
  });
});

describe("secureCookieFor", () => {
  const sent = (proto: string | null) => ({ get: () => proto });
  afterEach(() => vi.unstubAllEnvs());
  it("is secure behind an https proxy, and in production, and not otherwise", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(secureCookieFor(sent("https, http"))).toBe(true);
    expect(secureCookieFor(sent("http"))).toBe(false);
    expect(secureCookieFor(sent(null))).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(secureCookieFor(sent(null))).toBe(true);
  });
});
