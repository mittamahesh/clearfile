import type { StoredUser } from "@clearfile/db";
import { liveUsers } from "../live-db";
import { isLiveMode } from "../live-mode";
import type { AuthConfig } from "./config";
import { createDirectory, type Lookup } from "./directory";
import { parseUser } from "./users";

type Password = Extract<AuthConfig, { mode: "password" }>;

/**
 * A person added in the app, as the sign-in code sees them. The same checks as the environment
 * list apply (a role we know, a hash this code would make), so a row that was damaged by hand is
 * "no such person", never a way in.
 */
export function toAuthUser(row: StoredUser) {
  const user = parseUser({ email: row.email, name: row.name, role: row.role, hash: row.hash });
  return user === null ? undefined : { ...user, validFrom: row.validFrom };
}

/** The people added in the app, by email. Only a live workspace has any. */
const savedPerson: Lookup = async (email) => {
  const row = await (await liveUsers()).find(email);
  return row === null ? undefined : toAuthUser(row);
};

const directory = (config: Password) =>
  createDirectory(config.users, isLiveMode() ? savedPerson : null);

/**
 * Who a session cookie belongs to, right now. In a live workspace a person removed in the app is
 * "no such person" on their very next request. If the database cannot be reached the answer is
 * also "no such person": it fails closed, never open.
 */
export function sessionLookup(config: Password): Lookup {
  const { forSession } = directory(config);
  return async (email) => {
    try {
      return await forSession(email);
    } catch {
      return undefined;
    }
  };
}

/** Who may sign in with this email. Asks the database even for a person in the environment. */
export const signInLookup = (config: Password): Lookup => directory(config).forSignIn;
