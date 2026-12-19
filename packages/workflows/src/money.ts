import {
  type Approval,
  type CallBackRecord,
  type CheckName,
  can,
  checkCallBack,
  evaluateRelease,
  type GateCheck,
  instructionsKey,
  isUnknownClosing,
  lastFour,
  ok,
  type PaymentInstructions,
  phoneIsOnFile,
  type ReleaseDecision,
  type ReleaseInput,
  type Result,
  recordApproval,
  refuse,
  requestApproval,
  requestStanding,
  separationProblem,
  standingApprovals,
  type User,
  type VerifiedInstructions,
} from "@clearfile/core";
import { isFederalHoliday } from "@clearfile/rules";
import { partialInstructionsProblem } from "./account-fingerprint";
import { openQueue, resolveItem } from "./queue-sync";
import { trustSection } from "./settlement-checks";
import { type InstructionsState, instructionsFor, type WorkflowContext } from "./state";

/** Stands in for the preparer until a release is requested, so the gate says "held", not "fail". */
const NOT_REQUESTED = "release-not-requested";

const BLANK: PaymentInstructions = { payeeName: "", routingNumber: "", accountNumber: "" };

function phonesOnFile(ctx: WorkflowContext, fileId: string): string[] {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  return (file?.parties ?? [])
    .filter((p) => p.role === "payoffLender" || p.role === "lender")
    .flatMap((p) => (p.phone === undefined ? [] : [p.phone]));
}

/**
 * Who entered what a call-back vouches for: the phone number on file and the payment instructions.
 * A null is an entry made in the app that nobody is recorded for. Seeded or demo entries, which
 * were never typed in here, have no entrant and are not listed.
 */
function enteredBy(
  ctx: WorkflowContext,
  fileId: string,
  state: InstructionsState,
): (string | null)[] {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  const phones = (file?.parties ?? [])
    .filter((p) => p.role === "payoffLender" || p.role === "lender")
    .filter((p) => p.phone !== undefined)
    .flatMap((p) => {
      if (p.phoneEnteredBy !== undefined) return [p.phoneEnteredBy];
      return p.phoneEnteredAt !== undefined || p.phoneSource !== undefined ? [null] : [];
    });
  return state.details ? [...phones, state.details.enteredBy] : phones;
}

/** A holiday for the clock. A date outside the supported years counts as a holiday: fail closed. */
const holiday = (date: string): boolean => {
  const result = isFederalHoliday(date);
  return !result.ok || result.value;
};

/**
 * The release request of a file, when the person who asked for it is still in the office. A request
 * from someone who has been removed (or removed and added again) is not finished by others: it
 * is not passed on at all, so the gate sees no request and it has to be asked for again.
 */
export function standingRequest(
  ctx: WorkflowContext,
  state: InstructionsState,
): Approval | undefined {
  const approval =
    state.releaseApprovalId === null
      ? undefined
      : ctx.store.approvals.get(ctx.tenantId, state.releaseApprovalId);
  return approval !== undefined && requestStanding(ctx, approval).stands ? approval : undefined;
}

/** What an approval of a release is tied to: the verified instructions, or nothing that can match. */
export const releaseBinding = (verified: VerifiedInstructions | null): string =>
  verified === null ? "" : instructionsKey(verified);

/** The approvals of a release that count now, each with the instructions it was given for. */
function countingApprovals(
  ctx: WorkflowContext,
  approval: Approval | undefined,
  verified: VerifiedInstructions | null,
): ReleaseInput["approvals"] {
  if (approval === undefined) return [];
  return standingApprovals(ctx, approval, releaseBinding(verified)).counting.map((a) => ({
    userId: a.userId,
    instructions: a.instructions ?? "",
  }));
}

/**
 * Gathers what the money gate looks at for one file. Instructions that were reported changed but
 * could not be read (a smudged digit) are passed on blank, so the gate fails instead of guessing.
 */
export function buildReleaseInput(ctx: WorkflowContext, fileId: string): Result<ReleaseInput> {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  const state = instructionsFor(ctx, fileId);
  const { verified } = state;
  const unchanged = verified === null || state.changePending ? BLANK : verified;
  const requested: PaymentInstructions = state.requested ?? {
    payeeName: unchanged.payeeName,
    routingNumber: unchanged.routingNumber,
    accountNumber: unchanged.accountNumber,
  };
  const approval = standingRequest(ctx, state);
  const trust = trustSection(ctx, fileId);
  return ok({
    requested,
    verified,
    instructionsChangedAt: state.changedAt,
    phonesOnFile: phonesOnFile(ctx, fileId),
    callBack: state.callBack,
    enteredBy: enteredBy(ctx, fileId, state),
    preparedBy: approval?.requestedBy ?? NOT_REQUESTED,
    // Only approvals that count: from people still in the office who may still approve, and given
    // for exactly the instructions verified now. Anything else is not passed on to the gate.
    approvals: countingApprovals(ctx, approval, verified),
    reconciliation: {
      bankCents: trust.adjustedBankCents,
      bookCents: trust.bookCents,
      subLedgerCents: trust.clientTotalCents,
    },
    cdReceivedOn: ctx.ledger.facts[fileId]?.cdReceivedOn ?? null,
    // No closing date yet: pass nothing, so the Closing Disclosure clock cannot pass on a placeholder.
    consummationOn: isUnknownClosing(file.closingDate) ? null : file.closingDate,
    isHoliday: holiday,
  });
}

const NEXT_STEP: Record<CheckName, string> = {
  "instructions-locked":
    "Confirm the payee and account with the lender by phone, then verify them.",
  "instructions-unchanged": "Verify the changed instructions by phone before any money moves.",
  "routing-number-valid":
    "Get a correct routing number from the lender. It is never repaired here.",
  "call-back-verified": "Call a phone number already on the file and record the call.",
  "dual-approval": "Two people other than the preparer must approve the release.",
  "three-way-reconciliation": "Bring the bank, books and client ledgers into agreement.",
  "cd-clock": "Wait for the three-business-day Closing Disclosure clock, or fix the closing date.",
};

export interface FileRelease {
  fileId: string;
  decision: ReleaseDecision;
  /** Checks that are not passing, with the plain-language next step for each. */
  open: { check: GateCheck; nextStep: string }[];
  /** Only the last four digits ever leave this function. */
  requestedLastFour: string;
  verifiedLastFour: string | null;
}

/** Runs the money gate for a file. It only says whether a person may be asked to release. */
export function evaluateFileRelease(ctx: WorkflowContext, fileId: string): Result<FileRelease> {
  const input = buildReleaseInput(ctx, fileId);
  if (!input.ok) return refuse(input.reason);
  const decision = evaluateRelease(input.value);
  return ok({
    fileId,
    decision,
    open: decision.checks
      .filter((c) => c.status !== "pass")
      .map((check) => ({ check, nextStep: NEXT_STEP[check.name] })),
    requestedLastFour: lastFour(input.value.requested.accountNumber),
    verifiedLastFour: input.value.verified ? lastFour(input.value.verified.accountNumber) : null,
  });
}

/** A person records the call they made. The gate later checks the number is one already on file. */
export function recordCallBack(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  phoneDialed: string,
): Result<CallBackRecord> {
  if (!can(user, "money:callback", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot record call-backs`);
  }
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return refuse("File not found");
  const state = instructionsFor(ctx, fileId);
  // The person who entered the number or the instructions cannot be the one who vouches for them.
  const apart = separationProblem(user.id, enteredBy(ctx, fileId, state));
  if (apart !== null) return refuse(apart);
  const record: CallBackRecord = { verifiedBy: user.id, phoneDialed, at: ctx.deps.now() };
  state.callBack = record;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "money.call-back-recorded",
    subject: { type: "file", id: fileId },
    before: null,
    // The same comparison as the gate: by digits, so "(555) 010-0188" is the number "555-010-0188".
    after: phoneIsOnFile(phoneDialed, phonesOnFile(ctx, fileId))
      ? "called a number on file"
      : "called a number that is NOT on file",
  });
  return ok(record);
}

/**
 * After a good call-back, the requested instructions become the verified ones. This is the only
 * way a changed account becomes trusted, and it refuses without a call to a number on file made
 * after the change.
 */
/** Queue items raised when the reader sees changed payment instructions (see process-document). */
const CHANGED_ITEM_PREFIX = "queue:instructions-changed:";
/** Queue items raised when the inbox holds an email (see process-inbound). */
const INBOX_ITEM_PREFIX = "queue:inbox:";

export function verifyNewInstructions(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
): Result<VerifiedInstructions> {
  if (!can(user, "money:callback", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot verify payment instructions`);
  }
  const state = instructionsFor(ctx, fileId);
  if (state.requested === null) return refuse("There are no readable instructions to verify");
  // A document that only shows the last four digits cannot tell one account from another that ends
  // the same: no call makes it verifiable until a person types the full number.
  const partial = partialInstructionsProblem(state);
  if (partial !== null) return refuse(partial);
  const call = checkCallBack(
    state.callBack,
    phonesOnFile(ctx, fileId),
    state.changedAt,
    enteredBy(ctx, fileId, state),
  );
  if (call.status !== "pass") return refuse(call.detail);
  const verified: VerifiedInstructions = { ...state.requested, verifiedAt: ctx.deps.now() };
  state.verified = verified;
  state.changePending = false;
  // The held-wire item on Today has done its job once a person has verified the change.
  for (const item of openQueue(ctx)) {
    if (item.fileId !== fileId) continue;
    const emailId = item.id.startsWith(INBOX_ITEM_PREFIX)
      ? item.id.slice(INBOX_ITEM_PREFIX.length)
      : "";
    const heldWireEmail = ctx.ledger.inbox[emailId]?.classification.wireChange === true;
    if (item.id.startsWith(CHANGED_ITEM_PREFIX) || heldWireEmail) {
      resolveItem(ctx, item.id, user.id, "Verified by phone");
    }
  }
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "money.instructions-verified",
    subject: { type: "file", id: fileId },
    before: null,
    after: `account ending ${lastFour(verified.accountNumber)} verified by phone`,
  });
  return ok(verified);
}

/** The preparer asks for a release. It needs two other approvers. Nothing is sent. */
export function requestRelease(
  ctx: WorkflowContext,
  preparer: User,
  fileId: string,
): Result<Approval> {
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return refuse("File not found");
  const state = instructionsFor(ctx, fileId);
  const asked = requestApproval(
    ctx,
    preparer,
    { type: "money-release", id: `release:${fileId}` },
    2,
  );
  if (asked.ok) state.releaseApprovalId = asked.value.id;
  return asked;
}

export function approveRelease(
  ctx: WorkflowContext,
  approver: User,
  fileId: string,
): Result<Approval> {
  const state = ctx.ledger.instructions[fileId];
  const id = state?.releaseApprovalId;
  if (state === undefined || id == null) return refuse("No release has been requested");
  if (standingRequest(ctx, state) === undefined) {
    return refuse(
      "The person who asked for this release is no longer in the office, so it has to be asked for again",
    );
  }
  // An approval is for the instructions verified now. With none verified there is nothing to approve.
  if (state.verified === null) return refuse("No payment instructions are verified yet");
  return recordApproval(ctx, approver, id, releaseBinding(state.verified));
}
