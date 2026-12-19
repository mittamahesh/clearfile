import type { Role, User } from "@clearfile/core";
import { LIVE_TENANT_ID, livePersonId } from "@clearfile/workflows";
import { liveUsers } from "./live-db";
import { readLiveSetup } from "./live-mode";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Everyone who can sign in to the live office right now: the people in the environment and the
 * people added in the app, by the id the audit trail uses for them. The saved office keeps people
 * who were removed (the trail still names them), so this list, read from the sign-in directory on
 * every open, is what says who may act and whose earlier approval still counts. If the database
 * cannot be read this throws, and nothing is shown or done: it never guesses.
 */
export async function currentPeople(env: Env): Promise<Map<string, User>> {
  const people = new Map<string, User>();
  const add = (email: string, name: string, role: Role) => {
    const id = livePersonId(email);
    people.set(id, { id, tenantId: LIVE_TENANT_ID, name, role });
  };
  for (const row of await (await liveUsers(env)).list()) add(row.email, row.name, row.role);
  const setup = readLiveSetup(env);
  // The environment's people win over a saved row with the same email, as sign-in does.
  if (setup.mode === "live") for (const p of setup.people) add(p.email, p.name, p.role);
  return people;
}
