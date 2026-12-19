import { SYSTEM_ACTOR } from "@clearfile/workflows";
import { personFor } from "../acting-person";
import { withWorkspace } from "../with-workspace";
import type { Session } from "./session";
import { createThrottle } from "./throttle";

/** How many failed sign-ins may be written to the audit chain per quarter hour, in all. */
export const FAILURE_RECORDS_PER_WINDOW = 50;
const failureBudget = createThrottle({ max: FAILURE_RECORDS_PER_WINDOW, capacity: 1 });
const BUDGET_KEY = "failed-sign-in-records";
/**
 * In a live workspace each entry is saved with compare-and-swap. A lost race runs the write again
 * on the newer state, which is safe because an audit entry has no effect outside the workspace.
 */
const RETRIES = 3;

/**
 * Writes sign-in, failed sign-in and sign-out to the tenant audit chain, which lives in the same
 * workspace as everything else (in the demo, in memory, so "Start the demo over" clears it; in a
 * live workspace, saved with the rest). A failed sign-in
 * keeps only a short one-way fingerprint of the typed email, never the email and never the
 * password. Failures are capped so a flood of bad attempts cannot grow the chain without bound.
 */
export async function recordSignedIn(session: Session): Promise<void> {
  await withWorkspace(
    (rt) => {
      rt.ctx.audit.record({
        tenantId: rt.ctx.tenantId,
        actorId: personFor(rt, session).id,
        action: "auth.signed-in",
        subject: { type: "session", id: "sign-in" },
        before: null,
        after: `signed in: ${session.email}`,
      });
    },
    { retries: RETRIES },
  );
}

export async function recordSignedOut(session: Session): Promise<void> {
  await withWorkspace(
    (rt) => {
      rt.ctx.audit.record({
        tenantId: rt.ctx.tenantId,
        actorId: personFor(rt, session).id,
        action: "auth.signed-out",
        subject: { type: "session", id: "sign-in" },
        before: null,
        after: `signed out: ${session.email}`,
      });
    },
    { retries: RETRIES },
  );
}

export async function recordFailedSignIn(
  fingerprint: string,
  reason: "wrong" | "throttled",
  now: number,
): Promise<void> {
  if (failureBudget.isBlocked(BUDGET_KEY, now)) return;
  failureBudget.recordFailure(BUDGET_KEY, now);
  await withWorkspace(
    (rt) => {
      rt.ctx.audit.record({
        tenantId: rt.ctx.tenantId,
        actorId: SYSTEM_ACTOR,
        action: "auth.sign-in-failed",
        subject: { type: "session", id: "sign-in" },
        before: null,
        after: `${reason === "wrong" ? "sign-in failed" : "sign-in blocked"}: email ${fingerprint.slice(0, 16)}`,
      });
    },
    { retries: RETRIES },
  );
}
