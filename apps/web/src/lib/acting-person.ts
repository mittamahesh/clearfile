import type { Role, User } from "@clearfile/core";
import { livePersonId, type WorkflowContext } from "@clearfile/workflows";

/**
 * The person in the workspace who is signed in. A live office has a real person for each sign-in
 * (found by their email, so the audit trail points at them). The demo has only the seed's people,
 * one per role, and the role picks one.
 */
export function personFor(
  rt: { ctx: WorkflowContext; actAs(role: Role): User },
  session: { email: string; role: Role },
): User {
  const person = rt.ctx.store.users.get(rt.ctx.tenantId, livePersonId(session.email));
  return person ?? rt.actAs(session.role);
}
