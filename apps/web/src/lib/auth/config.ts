import { type AuthUser, parseUsers } from "./users";

/** Shortest SESSION_SECRET we accept, in characters. `openssl rand -base64 48` gives 64. */
export const MIN_SECRET_LENGTH = 32;

/**
 * - `off`: the local demo. Nobody signs in; the Act as switcher chooses the role.
 * - `password`: sign-in is on and set up.
 * - `closed`: sign-in is asked for but not set up (or AUTH_MODE is not a value we know).
 *   Everything answers 503. It never falls back to `off`.
 */
export type AuthConfig =
  | { mode: "off" }
  | { mode: "password"; secret: string; users: readonly AuthUser[] }
  | { mode: "closed" };

export type AuthEnv = Readonly<Record<string, string | undefined>>;

export const SIGN_IN_NOT_SET_UP = "Sign-in is not set up.";

export function readAuthConfig(env: AuthEnv): AuthConfig {
  const wanted = env.AUTH_MODE?.trim().toLowerCase();
  if (wanted === undefined || wanted === "off") return { mode: "off" };
  if (wanted !== "password") return { mode: "closed" };
  const secret = env.SESSION_SECRET ?? "";
  const users = parseUsers(env.CLEARFILE_USERS);
  if (secret.length < MIN_SECRET_LENGTH || users.length === 0) return { mode: "closed" };
  return { mode: "password", secret, users };
}

/** The mode the server is in right now. */
export const currentAuthConfig = (): AuthConfig => readAuthConfig(process.env);
