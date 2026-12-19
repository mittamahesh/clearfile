import type { AuthConfig } from "../auth/config";
import { loginThrottle } from "../auth/login";
import { hashPassword, verifyPassword } from "../auth/password";
import { liveUsers } from "../live-db";
import { recordPeopleEvent } from "./ledger";
import type { PeopleDeps } from "./service";

type Password = Extract<AuthConfig, { mode: "password" }>;

/** The People section's tools, on the real database and the real office. */
export async function livePeopleDeps(config: Password): Promise<PeopleDeps> {
  return {
    envUsers: config.users,
    users: await liveUsers(),
    now: Date.now,
    hash: (password) => hashPassword(password),
    verify: verifyPassword,
    throttle: loginThrottle(),
    record: recordPeopleEvent,
  };
}
