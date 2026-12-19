import type { AuthConfig } from "./config";
import { verifyAgainstNobody, verifyPassword } from "./password";
import { type Session, signSession, startSession } from "./session";
import { addressKey, createThrottle, emailFingerprint, emailKey, type Throttle } from "./throttle";
import type { AuthUser } from "./users";
import { findUser } from "./users";

export const WRONG_LOGIN = "That email and password did not match.";
export const TOO_MANY_ATTEMPTS = "Too many attempts. Try again in a few minutes.";

type Password = Extract<AuthConfig, { mode: "password" }>;

export type LoginResult =
  | { ok: true; session: Session; token: string }
  | { ok: false; reason: "wrong" | "throttled"; fingerprint: string };

export type LoginAttempt = {
  config: Password;
  throttle: Throttle;
  now: number;
  /** The client address from a trusted proxy, or null when there is none to trust. */
  address: string | null;
  email: string;
  password: string;
  /**
   * Finds the person for the email. Without it only the list in `config` is used. In a live
   * workspace it also looks at the people added in the app (lib/auth/live-directory.ts).
   */
  lookup?: (email: string) => Promise<AuthUser | undefined>;
};

/**
 * Checks one sign-in. Every failure looks the same from outside: an unknown email runs a real
 * scrypt check against a stand-in hash, so it takes as long as a wrong password. A blocked email
 * or address is refused before any password work, and says so the same way whether or not the
 * email exists. Failures count against the email and the address; a success clears the email's
 * count (not the address's, so one good account cannot be used to reset a guessing run).
 */
export async function attemptLogin(attempt: LoginAttempt): Promise<LoginResult> {
  const { config, throttle, now, address, email, password } = attempt;
  const lookup = attempt.lookup ?? (async (wanted: string) => findUser(config.users, wanted));
  const byEmail = emailKey(email);
  const keys = address === null ? [byEmail] : [byEmail, addressKey(address)];
  const fingerprint = emailFingerprint(email);
  if (keys.some((key) => throttle.isBlocked(key, now))) {
    return { ok: false, reason: "throttled", fingerprint };
  }
  const user = await lookup(email);
  const failed = (): LoginResult => {
    for (const key of keys) throttle.recordFailure(key, now);
    return { ok: false, reason: "wrong", fingerprint };
  };
  if (user === undefined) {
    await verifyAgainstNobody(password);
    return failed();
  }
  if (!(await verifyPassword(password, user.hash))) return failed();
  throttle.clear(byEmail);
  // A person's record can say "older sessions are void" from a moment a faster server clock set.
  const payload = startSession(user, Math.max(now, user.validFrom ?? now));
  const session = { email: user.email, name: user.name, role: user.role, payload };
  return { ok: true, session, token: signSession(payload, config.secret) };
}

const LOGIN_THROTTLE = Symbol.for("clearfile.login-throttle");
type Holder = { [LOGIN_THROTTLE]?: Throttle };

/** The one throttle the whole server shares (it lives on globalThis like the workspace). */
export function loginThrottle(): Throttle {
  const holder = globalThis as Holder;
  holder[LOGIN_THROTTLE] ??= createThrottle();
  return holder[LOGIN_THROTTLE];
}

/** For tests: forget every count. */
export function resetLoginThrottle(): void {
  delete (globalThis as Holder)[LOGIN_THROTTLE];
}
