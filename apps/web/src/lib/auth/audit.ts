import { SYSTEM_ACTOR } from "@clearfile/workflows";
import { getWorkspace } from "../runtime";
import type { Session } from "./session";
import { createThrottle } from "./throttle";

/** How many failed sign-ins may be written to the audit chain per quarter hour, in all. */
export const FAILURE_RECORDS_PER_WINDOW = 50;
const failureBudget = createThrottle({ max: FAILURE_RECORDS_PER_WINDOW, capacity: 1 });
const BUDGET_KEY = "failed-sign-in-records";

/**
 * Writes sign-in, failed sign-in and sign-out to the tenant audit chain, which lives in the same
 * in-memory workspace as everything else (so "Start the demo over" clears it). A failed sign-in
 * keeps only a short one-way fingerprint of the typed email, never the email and never the
 * password. Failures are capped so a flood of bad attempts cannot grow the chain without bound.
 */
export async function recordSignedIn(session: Session): Promise<void> {
  const rt = await getWorkspace();
  rt.ctx.audit.record({
    tenantId: rt.ctx.tenantId,
    actorId: rt.actAs(session.role).id,
    action: "auth.signed-in",
    subject: { type: "session", id: "sign-in" },
    before: null,
    after: `signed in: ${session.email}`,
  });
}

export async function recordSignedOut(session: Session): Promise<void> {
  const rt = await getWorkspace();
  rt.ctx.audit.record({
    tenantId: rt.ctx.tenantId,
    actorId: rt.actAs(session.role).id,
    action: "auth.signed-out",
    subject: { type: "session", id: "sign-in" },
    before: null,
    after: `signed out: ${session.email}`,
  });
}

export async function recordFailedSignIn(
  fingerprint: string,
  reason: "wrong" | "throttled",
  now: number,
): Promise<void> {
  if (failureBudget.isBlocked(BUDGET_KEY, now)) return;
  failureBudget.recordFailure(BUDGET_KEY, now);
  const rt = await getWorkspace();
  rt.ctx.audit.record({
    tenantId: rt.ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "auth.sign-in-failed",
    subject: { type: "session", id: "sign-in" },
    before: null,
    after: `${reason === "wrong" ? "sign-in failed" : "sign-in blocked"}: email ${fingerprint.slice(0, 16)}`,
  });
}
