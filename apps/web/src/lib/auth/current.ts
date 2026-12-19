import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACTOR_COOKIE, type ActingRole, parseActingRole } from "../acting-user";
import { currentAuthConfig, SIGN_IN_NOT_SET_UP } from "./config";
import { sessionLookup } from "./live-directory";
import { resolveSessionWith, SESSION_COOKIE, type Session } from "./session";

/** Who is signed in on this request, or null when nobody is (or when sign-in is off). */
export async function currentSession(): Promise<Session | null> {
  const config = currentAuthConfig();
  if (config.mode !== "password") return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return resolveSessionWith(token, config.secret, sessionLookup(config), Date.now());
}

/**
 * The signed-in person, for code that must not run without one. When sign-in is off it returns
 * null (the local demo). When sign-in is on and nobody is signed in, the request is sent to the
 * sign-in page. When sign-in is not set up it fails. This is the second lock behind the proxy:
 * every server action and every screen that reads the actor goes through it.
 */
export async function requireSession(): Promise<Session | null> {
  const config = currentAuthConfig();
  if (config.mode === "off") return null;
  if (config.mode === "closed") throw new Error(SIGN_IN_NOT_SET_UP);
  const session = await currentSession();
  if (session === null) redirect("/login");
  return session;
}

/**
 * The role this request acts as. With sign-in on it is the signed-in person's role and nothing
 * else: the Act as cookie is not even read, so a forged one has no effect.
 */
export async function getActingRole(): Promise<ActingRole> {
  const session = await requireSession();
  if (session !== null) return session.role;
  return parseActingRole((await cookies()).get(ACTOR_COOKIE)?.value);
}

/** The signed-in email, for the daily AI limit; null in the local demo. */
export async function signedInEmail(): Promise<string | null> {
  return (await requireSession())?.email ?? null;
}

/** Act as is only for the local demo. With sign-in on, a person cannot become someone else. */
export function assertActAsAllowed(): void {
  if (currentAuthConfig().mode !== "off") {
    throw new Error("Switching who you act as is turned off while sign-in is on.");
  }
}

/** True when the Act as switcher should be shown. */
export const actAsAvailable = (): boolean => currentAuthConfig().mode === "off";
