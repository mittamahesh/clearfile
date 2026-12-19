import type { AuthUser } from "./users";
import { findUser } from "./users";

/** Looks a person up by email, or says there is no such person. */
export type Lookup = (email: string) => Promise<AuthUser | undefined>;

/**
 * Where people who may sign in are found: the list from the environment (set up by an
 * administrator, which wins on a repeated email) and, in a live workspace, the people added in the
 * app. `saved` is null when there is no database (the demo).
 */
export function createDirectory(
  envUsers: readonly AuthUser[],
  saved: Lookup | null,
): { forSession: Lookup; forSignIn: Lookup } {
  return {
    /** Per request. A person in the environment needs no database call. */
    async forSession(email) {
      const fromEnv = findUser(envUsers, email);
      if (fromEnv !== undefined || saved === null) return fromEnv;
      return saved(email);
    },
    /**
     * At sign-in the database is asked even when the environment has the person, so a person from
     * the environment and anyone else take the same steps and the same time. The environment still wins.
     */
    async forSignIn(email) {
      const fromSaved = saved === null ? undefined : await saved(email);
      return findUser(envUsers, email) ?? fromSaved;
    },
  };
}
