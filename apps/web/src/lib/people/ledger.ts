import { livePersonId } from "@clearfile/workflows";
import { personFor } from "../acting-person";
import { withWorkspace } from "../with-workspace";
import { wallTime } from "../workspace/basics";
import type { PeopleEvent } from "./service";

/**
 * How many times a lost race may run an entry again. An entry only touches the office's own
 * record, with no effect outside it, so running it again on the newer state is safe.
 */
const RETRIES = 3;

/**
 * Writes one change to the people to the office's audit trail, saved with the rest of the office.
 * A new person (or a changed role) is also put in the office's own list of people, so the trail
 * names them. A removed person stays in that list, because the trail still names them.
 */
export async function recordPeopleEvent(event: PeopleEvent): Promise<void> {
  await withWorkspace(
    (rt) => {
      const { ctx } = rt;
      const id = livePersonId(event.person.email);
      if (event.keepRecord) {
        ctx.store.users.put(ctx.tenantId, {
          id,
          tenantId: ctx.tenantId,
          name: event.person.name,
          role: event.person.role,
        });
      }
      ctx.audit.record({
        tenantId: ctx.tenantId,
        actorId: personFor(rt, event.by).id,
        action: event.action,
        subject: { type: "person", id },
        before: event.before,
        after: event.after,
      });
    },
    { retries: RETRIES },
  );
}

/** What the People section shows as "recent changes": the newest first. */
export type PeopleChange = { id: string; at: string; text: string };

export async function recentPeopleChanges(
  rt: {
    ctx: {
      audit: {
        list(tenantId: string): { id: string; at: string; action: string; after: string | null }[];
      };
      tenantId: string;
    };
  },
  limit = 5,
): Promise<PeopleChange[]> {
  return rt.ctx.audit
    .list(rt.ctx.tenantId)
    .filter((event) => event.action.startsWith("people."))
    .reverse()
    .slice(0, limit)
    .map((event) => ({ id: event.id, at: wallTime(event.at), text: event.after ?? "" }));
}
