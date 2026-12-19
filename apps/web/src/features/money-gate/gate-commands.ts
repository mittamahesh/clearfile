import { can, lastFour, requestStanding, standingApprovals, type User } from "@clearfile/core";
import {
  approveRelease,
  type DemoRuntime,
  evaluateFileRelease,
  type FileRelease,
  recordCallBack,
  releaseBinding,
  requestRelease,
  verifyNewInstructions,
} from "@clearfile/workflows";
import type { ActingRole } from "../../lib/acting-user";
import { AUTHORISED_COPY } from "./gate-copy";
import { present, unwrap } from "./guards";
import { type ActionResult, done, noted, refused } from "./types";

type Runtime = Pick<DemoRuntime, "ctx" | "actAs">;

export const RELEASE_AUTHORISED = "money.release-authorised";
export const CALL_NOTED = "money.call-back-noted";

const NOTE_LIMIT = 300;

function gateOf(rt: Runtime, fileId: string): FileRelease | null {
  const gate = evaluateFileRelease(rt.ctx, fileId);
  return gate.ok ? gate.value : null;
}

/** The release request, if the person who asked for it is still in the office. */
function approvalOf(rt: Runtime, fileId: string) {
  const state = rt.ctx.ledger.instructions[fileId];
  const id = state?.releaseApprovalId ?? null;
  const asked = id === null ? undefined : rt.ctx.store.approvals.get(rt.ctx.tenantId, id);
  return asked !== undefined && requestStanding(rt.ctx, asked).stands ? asked : undefined;
}

/** True once a person has authorised this file's release. It is read from the audit trail. */
export function isAuthorised(rt: Pick<DemoRuntime, "ctx">, fileId: string): boolean {
  return rt.ctx.audit
    .list(rt.ctx.tenantId)
    .some((event) => event.action === RELEASE_AUTHORISED && event.subject.id === fileId);
}

/** A person records the call they made. A number that is not on the file does not count. */
export function recordCall(
  rt: Runtime,
  role: ActingRole,
  fileId: string,
  phone: string,
  note: string,
): ActionResult {
  const dialled = phone.trim();
  if (dialled === "") return refused("Enter the number you dialled.");
  const user = rt.actAs(role);
  const recorded = recordCallBack(rt.ctx, user, fileId, dialled);
  if (!recorded.ok) return refused(recorded.reason);
  const words = note.trim().slice(0, NOTE_LIMIT);
  if (words !== "") {
    rt.ctx.audit.record({
      tenantId: rt.ctx.tenantId,
      actorId: user.id,
      action: CALL_NOTED,
      subject: { type: "file", id: fileId },
      before: null,
      after: words,
    });
  }
  const checks = unwrap(evaluateFileRelease(rt.ctx, fileId)).decision.checks;
  const check = present(
    checks.find((c) => c.name === "call-back-verified"),
    "The call-back check",
  );
  return check.status === "pass"
    ? done("Call recorded. It went to a number kept on the file, after the change arrived.")
    : noted(`Call recorded, but it does not count yet. ${check.detail}`);
}

/** After a good call, the new instructions become the verified ones. */
export function verifyInstructions(rt: Runtime, role: ActingRole, fileId: string): ActionResult {
  const verified = verifyNewInstructions(rt.ctx, rt.actAs(role), fileId);
  return verified.ok
    ? done(
        `Verified by phone. The account ending ${lastFour(verified.value.accountNumber)} is now the verified one.`,
      )
    : refused(verified.reason);
}

/** The preparer asks for a release. It only goes ahead once the other six checks pass. */
export function askForRelease(rt: Runtime, role: ActingRole, fileId: string): ActionResult {
  const user = rt.actAs(role);
  if (approvalOf(rt, fileId) !== undefined) return refused("A release has already been requested.");
  const gate = gateOf(rt, fileId);
  if (gate === null) return refused("The release cannot be checked right now.");
  const blocking = gate.open.find((o) => o.check.name !== "dual-approval");
  if (blocking !== undefined) return refused(`Not yet. ${blocking.nextStep}`);
  const asked = requestRelease(rt.ctx, user, fileId);
  return asked.ok
    ? done(`Release requested by ${user.name}. Two other people now need to approve it.`)
    : refused(asked.reason);
}

export function approveAsActor(rt: Runtime, role: ActingRole, fileId: string): ActionResult {
  const user = rt.actAs(role);
  const approved = approveRelease(rt.ctx, user, fileId);
  if (!approved.ok) return refused(approved.reason);
  const { requiredApprovers } = approved.value;
  // Count the approvals that still count, not everything ever given.
  const counting = standingApprovals(
    rt.ctx,
    approved.value,
    releaseBinding(
      present(rt.ctx.ledger.instructions[fileId], "The payment instructions").verified,
    ),
  ).counting.length;
  return done(
    counting >= requiredApprovers
      ? `${user.name} approved. Both approvals are in.`
      : `${user.name} approved. ${counting} of ${requiredApprovers} so far.`,
  );
}

function mayAuthorise(rt: Runtime, user: User, fileId: string): string | null {
  if (!can(user, "money:approve", { tenantId: rt.ctx.tenantId, fileId })) {
    return `A ${user.role} cannot authorise a release.`;
  }
  if (approvalOf(rt, fileId)?.requestedBy === user.id) {
    return `${user.name} prepared this release, so someone else has to authorise it.`;
  }
  return null;
}

/**
 * Records that a person authorised the release. Nothing is sent: the bank portal sends the
 * funds. The gate is checked again here, so a stale page cannot authorise a held payment.
 */
export function authoriseRelease(rt: Runtime, role: ActingRole, fileId: string): ActionResult {
  const user = rt.actAs(role);
  if (isAuthorised(rt, fileId)) return refused(AUTHORISED_COPY);
  if (gateOf(rt, fileId)?.decision.canRelease !== true) {
    return refused("Every check has to pass before a release can be authorised.");
  }
  const why = mayAuthorise(rt, user, fileId);
  if (why !== null) return refused(why);
  rt.ctx.audit.record({
    tenantId: rt.ctx.tenantId,
    actorId: user.id,
    action: RELEASE_AUTHORISED,
    subject: { type: "file", id: fileId },
    before: null,
    after: "all seven checks passed; funds are sent by the bank portal",
  });
  return done(AUTHORISED_COPY);
}
