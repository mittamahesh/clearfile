import type { User } from "@clearfile/core";
import type { DemoRuntime } from "@clearfile/workflows";
import { cookies } from "next/headers";
import { personFor } from "./acting-person";
import { ACTOR_COOKIE, parseActingRole } from "./acting-user";
import { requireSession } from "./auth/current";
import { getWorkspace } from "./runtime";

/**
 * The person this request acts as.
 *
 * With sign-in off (the local demo) it is whoever the sidebar switcher chose, from its cookie.
 * With sign-in on it comes from the signed session alone: the switcher cookie is never read, and
 * a request with no valid session is sent to the sign-in page. The person's own name is shown,
 * and the work is done with the permissions of their role. In a live workspace it is the signed-in
 * person's own record. An action passes the workspace copy it is changing, so both agree.
 */
export async function getActor(given?: DemoRuntime): Promise<User> {
  const session = await requireSession();
  const rt = given ?? (await getWorkspace());
  // The name and role are the current list's, not the saved record's (an office record can lag).
  if (session !== null)
    return { ...personFor(rt, session), name: session.name, role: session.role };
  const jar = await cookies();
  return rt.actAs(parseActingRole(jar.get(ACTOR_COOKIE)?.value));
}
