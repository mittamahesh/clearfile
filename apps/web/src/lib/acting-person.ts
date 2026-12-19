import type { Role, User } from "@clearfile/core";
import { livePersonId, type WorkflowContext } from "@clearfile/workflows";

/**
 * The person in the workspace who is signed in. A live office has a real person for each sign-in
 * (found by their email, so the audit trail points at them). The demo has only the seed's people,
 * one per role, and the role picks one.
 */
export function personFor(
  rt: { ctx: WorkflowContext; workspace?: string; actAs(role: Role): User },
  session: { email: string; name?: string; role: Role },
): User {
  const person = rt.ctx.store.users.get(rt.ctx.tenantId, livePersonId(session.email));
  if (person !== undefined) return person;
  // A person added in the app whose record is not saved yet is still themselves, by email. Only
  // the demo, where nobody signs in by name, borrows the seed's person for the role.
  if (rt.workspace === "live") {
    return {
      id: livePersonId(session.email),
      tenantId: rt.ctx.tenantId,
      name: session.name ?? session.email,
      role: session.role,
    };
  }
  return rt.actAs(session.role);
}

/**
 * The same workspace, but `actAs` hands back the person who is acting for their own role. A live
 * office can have two closers, and the money gate counts people (two different people must
 * approve), so it must be the signed-in person and not just the first one with the role. For
 * every other role, and for the demo (where the person is the seed's one for the role), nothing
 * changes.
 */
export function actingAs<R extends { actAs(role: Role): User }>(rt: R, actor: User): R {
  return { ...rt, actAs: (role: Role) => (role === actor.role ? actor : rt.actAs(role)) };
}
