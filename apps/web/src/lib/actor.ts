import type { User } from "@clearfile/core";
import { cookies } from "next/headers";
import { ACTOR_COOKIE, parseActingRole } from "./acting-user";
import { getWorkspace } from "./runtime";

/** The person this browser is acting as, from the cookie the sidebar switcher sets. */
export async function getActor(): Promise<User> {
  const jar = await cookies();
  const rt = await getWorkspace();
  return rt.actAs(parseActingRole(jar.get(ACTOR_COOKIE)?.value));
}
