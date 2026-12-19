import type { User } from "@clearfile/core";
import { cookies } from "next/headers";
import { ACTOR_COOKIE, parseActingRole } from "./acting-user";
import { requireSession } from "./auth/current";
import { getWorkspace } from "./runtime";

/**
 * The person this request acts as.
 *
 * With sign-in off (the local demo) it is whoever the sidebar switcher chose, from its cookie.
 * With sign-in on it comes from the signed session alone: the switcher cookie is never read, and
 * a request with no valid session is sent to the sign-in page. The person's own name is shown,
 * and the work is done with the permissions of their role.
 */
export async function getActor(): Promise<User> {
  const session = await requireSession();
  const rt = await getWorkspace();
  if (session !== null) return { ...rt.actAs(session.role), name: session.name };
  const jar = await cookies();
  return rt.actAs(parseActingRole(jar.get(ACTOR_COOKIE)?.value));
}
