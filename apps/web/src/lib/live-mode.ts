import { readDatabaseUrl } from "@clearfile/db";
import type { LivePerson } from "@clearfile/workflows";
import { readAuthConfig } from "./auth/config";

/** Said to a person when the database is missing or unusable. It never names or repeats a setting. */
export const LIVE_NOT_READY_MESSAGE = "Live mode is on but the database is not set up.";
export const LIVE_NEEDS_SIGN_IN_MESSAGE = "Live mode is on but sign-in is not turned on.";
export const LIVE_MODE_UNKNOWN_MESSAGE = "The workspace mode is not one this server knows.";
/** Money actions stay off in a live workspace until their change is reviewed (docs/deploy-vercel.md). */
export const MONEY_OFF_MESSAGE = "Money actions are not switched on for live workspaces yet.";
/** Shown when the database cannot be reached after start. No driver text, no address. */
export const DATABASE_UNREACHABLE_MESSAGE =
  "The workspace database could not be reached. Nothing was changed. Try again in a moment.";

export const DEFAULT_OFFICE_NAME = "My office";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * - `demo`: the default. The sample workspace in memory, exactly as before.
 * - `live`: ready. A saved office starting empty, shared by every server.
 * - `unavailable`: live was asked for but cannot start. Everything answers 503. It never falls
 *   back to the demo or to memory, so real work can never land somewhere it would be lost.
 */
export type LiveSetup =
  | { mode: "demo" }
  | {
      mode: "live";
      connectionString: string;
      officeName: string;
      people: LivePerson[];
    }
  | { mode: "unavailable"; message: string };

function officeName(env: Env): string {
  const name = env.OFFICE_NAME?.trim().slice(0, 100);
  return name === undefined || name === "" ? DEFAULT_OFFICE_NAME : name;
}

/** Reads WORKSPACE_MODE and, for live, everything the live workspace needs from the environment. */
export function readLiveSetup(env: Env): LiveSetup {
  const wanted = env.WORKSPACE_MODE?.trim().toLowerCase() ?? "";
  if (wanted === "" || wanted === "demo") return { mode: "demo" };
  if (wanted !== "live") return { mode: "unavailable", message: LIVE_MODE_UNKNOWN_MESSAGE };
  const database = readDatabaseUrl(env);
  if (!database.ok) return { mode: "unavailable", message: LIVE_NOT_READY_MESSAGE };
  // A real office's files must not be open to anyone who finds the address.
  const auth = readAuthConfig(env);
  if (auth.mode !== "password") {
    return { mode: "unavailable", message: LIVE_NEEDS_SIGN_IN_MESSAGE };
  }
  return {
    mode: "live",
    connectionString: database.connectionString,
    officeName: officeName(env),
    people: auth.users.map(({ email, name, role }) => ({ email, name, role })),
  };
}

/** True when the server runs a live workspace (or was asked to and cannot). Never true for the demo. */
export const isLiveMode = (env: Env = process.env): boolean => readLiveSetup(env).mode !== "demo";

/** A live workspace cannot start or cannot be reached. The message is safe to show. */
export class LiveUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LiveUnavailableError";
  }
}
