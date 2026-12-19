"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { recordFailedSignIn, recordSignedIn, recordSignedOut } from "../../lib/auth/audit";
import { currentAuthConfig, SIGN_IN_NOT_SET_UP } from "../../lib/auth/config";
import { currentSession } from "../../lib/auth/current";
import { signInLookup } from "../../lib/auth/live-directory";
import { attemptLogin, loginThrottle, TOO_MANY_ATTEMPTS, WRONG_LOGIN } from "../../lib/auth/login";
import { safeNextPath } from "../../lib/auth/next-path";
import { SESSION_COOKIE, secureCookieFor, sessionCookieSettings } from "../../lib/auth/session";
import { clientAddress } from "../../lib/auth/throttle";
import { LiveUnavailableError } from "../../lib/live-mode";

/** What the sign-in form shows after a try. The email comes back so it is not typed twice. */
export type LoginState = { message: string; email: string } | null;

const MAX_FIELD = 320;
const text = (data: FormData, key: string): string => {
  const value = data.get(key);
  return typeof value === "string" ? value.slice(0, MAX_FIELD) : "";
};

/**
 * Signs a person in. Every failure gets the same words, and a blocked email or address gets one
 * other sentence that says nothing about whether the email exists. On success the signed session
 * cookie is set and the person goes to the page they asked for (a same-site path only).
 */
export async function loginAction(_: LoginState, data: FormData): Promise<LoginState> {
  const config = currentAuthConfig();
  if (config.mode === "off") redirect("/");
  const email = text(data, "email");
  if (config.mode === "closed") return { message: SIGN_IN_NOT_SET_UP, email };

  const [sent, now] = [await headers(), Date.now()];
  const result = await attemptLogin({
    config,
    throttle: loginThrottle(),
    now,
    address: clientAddress(sent.get("x-forwarded-for"), process.env.TRUST_PROXY),
    email,
    password: text(data, "password"),
    lookup: signInLookup(config),
  }).catch((error: unknown) => {
    // The saved list of people cannot be reached: nobody is signed in, and it is said plainly.
    if (error instanceof LiveUnavailableError) return error;
    throw error;
  });
  if (result instanceof LiveUnavailableError) return { message: result.message, email };
  if (!result.ok) {
    await recordFailedSignIn(result.fingerprint, result.reason, now);
    return { message: result.reason === "throttled" ? TOO_MANY_ATTEMPTS : WRONG_LOGIN, email };
  }
  (await cookies()).set(
    SESSION_COOKIE,
    result.token,
    sessionCookieSettings(result.session.payload, now, secureCookieFor(sent)),
  );
  await recordSignedIn(result.session);
  redirect(safeNextPath(text(data, "next")));
}

/** Signs out: the session cookie is cleared and the person goes to the sign-in page. */
export async function logoutAction(): Promise<void> {
  if (currentAuthConfig().mode === "off") redirect("/");
  const session = await currentSession();
  (await cookies()).set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: secureCookieFor(await headers()),
    maxAge: 0,
  });
  if (session !== null) await recordSignedOut(session);
  redirect("/login");
}
