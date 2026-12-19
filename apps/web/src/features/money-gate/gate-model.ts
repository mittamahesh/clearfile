import {
  type Approval,
  type CheckName,
  type CheckStatus,
  can,
  lastFour,
  type PaymentInstructions,
  requestStanding,
  standingApprovals,
  type TitleFile,
  type User,
  type VerifiedInstructions,
} from "@clearfile/core";
import {
  buildReleaseInput,
  buildSettlement,
  type DemoRuntime,
  evaluateFileRelease,
  type FileRelease,
  releaseBinding,
  shortDate,
  type WorkflowContext,
} from "@clearfile/workflows";
import { fileSlug } from "../../lib/file-resolve";
import { type ActorModel, buildActor } from "./gate-actor";
import { isAuthorised } from "./gate-commands";
import { CHECK_CHIPS, CHECK_TITLES, type CheckTone } from "./gate-copy";
import { buildSteps, type StepModel } from "./gate-steps";
import { present, unwrap } from "./guards";

type Runtime = Pick<DemoRuntime, "ctx">;
type Tone = "clear" | "review" | "held" | "waiting";

export type CheckRow = {
  id: CheckName;
  title: string;
  status: CheckStatus;
  tone: CheckTone;
  chip: string;
  detail: string;
  nextStep: string | null;
};

export type InstructionRow = {
  id: "payee" | "routing" | "account";
  label: string;
  onFile: string;
  requested: string;
  differs: boolean;
  /** Said under the requested value when the row needs more than "different", or null. */
  note: string | null;
};

/** The last four digits match but the whole account number does not: it is another account. */
export const RE_ENTERED_NOTE =
  "Entered again with the same last four digits, but the whole account number is different. It is another account.";

export type GateModel = {
  fileId: string;
  slug: string;
  address: string;
  status: { tone: Tone; label: string; detail: string };
  canRelease: boolean;
  authorised: boolean;
  alert: { title: string; body: string } | null;
  payment: { payee: string; amount: string; note: string };
  instructions: {
    rows: InstructionRow[];
    onFileSource: string;
    requestedSource: string;
    pending: boolean;
  };
  phones: Array<{ name: string; phone: string }>;
  callBack: { by: string; phone: string; counts: boolean } | null;
  checks: CheckRow[];
  approvals: {
    requestedBy: string | null;
    required: number;
    /** Only approvals that count: the person is still in the office and may still approve. */
    approvers: string[];
    /** Approvals that were given and no longer count, with the reason, in plain language. */
    voided: string[];
    /** Why an earlier release request no longer stands (its preparer is gone), or null. */
    requestGone: string | null;
  };
  actor: ActorModel;
  steps: StepModel[];
};

export type GateResult = { ok: true; model: GateModel } | { ok: false; reason: string };

const maskAccount = (value: string): string =>
  value === "" ? "Not received" : `•••${lastFour(value)}`;
const maskRouting = (value: string): string =>
  value === "" ? "Not received" : `•••••${lastFour(value)}`;

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function instructionRows(
  verified: PaymentInstructions | null,
  requested: PaymentInstructions,
  reEntered: boolean,
): InstructionRow[] {
  const v = verified ?? { payeeName: "", routingNumber: "", accountNumber: "" };
  const known = verified !== null;
  return [
    {
      id: "payee",
      label: "Payee",
      onFile: known ? v.payeeName : "None verified",
      requested: requested.payeeName || "Not received",
      differs: known && !sameName(v.payeeName, requested.payeeName),
      note: null,
    },
    {
      id: "routing",
      label: "Routing",
      onFile: known ? maskRouting(v.routingNumber) : "None verified",
      requested: maskRouting(requested.routingNumber),
      differs: known && lastFour(v.routingNumber) !== lastFour(requested.routingNumber),
      note: null,
    },
    {
      id: "account",
      label: "Account",
      onFile: known ? maskAccount(v.accountNumber) : "None verified",
      requested: maskAccount(requested.accountNumber),
      differs:
        known && (lastFour(v.accountNumber) !== lastFour(requested.accountNumber) || reEntered),
      note: known && reEntered ? RE_ENTERED_NOTE : null,
    },
  ];
}

function statusOf(
  gate: FileRelease,
  flags: { authorised: boolean; pending: boolean; hasInstructions: boolean; requested: boolean },
): GateModel["status"] {
  const first = gate.open[0];
  if (flags.authorised) {
    return {
      tone: "clear",
      label: "Release authorised",
      detail: "Funds are sent by the bank portal.",
    };
  }
  if (first === undefined) {
    return { tone: "clear", label: "Ready to release", detail: "Every check passes." };
  }
  if (!flags.hasInstructions) {
    return {
      tone: "waiting",
      label: "Waiting for instructions",
      detail: "No wire instructions have been read yet.",
    };
  }
  if (flags.pending) {
    return { tone: "held", label: "Held", detail: "New wire instructions need a phone check." };
  }
  if (first.check.name !== "dual-approval") {
    return { tone: "held", label: "Held", detail: first.nextStep };
  }
  return {
    tone: "review",
    label: "Needs approvals",
    detail: flags.requested ? first.check.detail : "Ready to ask for the release.",
  };
}

/** The approval as it stands now: only the approvals that count, and the ones that no longer do. */
function countedApproval(
  ctx: WorkflowContext,
  approval: Approval,
  verified: VerifiedInstructions | null,
) {
  // The same rule the gate is given: people who may act, for the instructions verified now.
  const { counting, voided } = standingApprovals(ctx, approval, releaseBinding(verified));
  const counted: Approval = {
    ...approval,
    approvals: counting,
    status: counting.length >= approval.requiredApprovers ? "approved" : "pending",
  };
  return { counted, voided };
}

function phonesOnFile(file: TitleFile) {
  return file.parties.flatMap((p) =>
    (p.role === "payoffLender" || p.role === "lender") && p.phone !== undefined
      ? [{ name: p.name, phone: p.phone }]
      : [],
  );
}

/** The newest email that asked to change this file's wire instructions. */
function wireEmail(ctx: WorkflowContext, fileId: string) {
  return Object.values(ctx.ledger.inbox)
    .filter((r) => r.fileId === fileId && r.classification.wireChange)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
}

/**
 * Everything the money gate screen shows for one file, as the given person: the one signed in,
 * never "the first user with that role" (an office can have two closers, and the gate counts people).
 */
export function buildGateModel(rt: Runtime, fileId: string, person: User): GateResult {
  const { ctx } = rt;
  const gate = evaluateFileRelease(ctx, fileId);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  // The gate only answers for a file that exists, so everything below is there to be read.
  const file = present(ctx.store.files.get(ctx.tenantId, fileId), "The file");
  const input = unwrap(buildReleaseInput(ctx, fileId));
  const state = present(ctx.ledger.instructions[fileId], "The payment instructions");
  const asked =
    state.releaseApprovalId === null
      ? undefined
      : ctx.store.approvals.get(ctx.tenantId, state.releaseApprovalId);
  // A request from someone who is gone is not shown as a request: it has to be asked for again.
  const standing = asked === undefined ? null : requestStanding(ctx, asked);
  const approval = standing?.stands ? asked : undefined;
  const users = ctx.store.users.list(ctx.tenantId);
  const nameOf = (id: string): string => users.find((u) => u.id === id)?.name ?? "Someone";
  const authorised = isAuthorised(rt, fileId);
  const pending = state.changePending;
  // Instructions wait for a phone check when a change is pending, and also the first time a payee
  // is ever read: nothing is verified yet, so there is no "change", but the same call-back applies.
  const awaitingVerification = pending || (input.verified === null && state.requested !== null);
  const { requested, verified } = input;
  // Same last four, different whole account: only the keyed fingerprints can tell, and only when
  // both sides have one (a document that shows the last four has none).
  const reEntered =
    state.verified?.fingerprint !== undefined &&
    state.requested?.fingerprint !== undefined &&
    state.verified.fingerprint !== state.requested.fingerprint;
  const hasInstructions = verified !== null || requested.accountNumber !== "";
  const lender = file.parties.find((p) => p.role === "payoffLender");
  const email = wireEmail(ctx, fileId);
  const total = unwrap(buildSettlement(ctx, fileId)).payoff.display.total;
  const checks: CheckRow[] = gate.value.decision.checks.map((check) => ({
    id: check.name,
    title: CHECK_TITLES[check.name],
    status: check.status,
    tone: CHECK_CHIPS[check.status].tone,
    chip: CHECK_CHIPS[check.status].label,
    detail: check.detail,
    nextStep: gate.value.open.find((o) => o.check.name === check.name)?.nextStep ?? null,
  }));
  // The raw list is never read below: a removed person's approval, or one whose role can no longer
  // approve, does not count, and the screen says so.
  const view = approval === undefined ? undefined : countedApproval(ctx, approval, input.verified);
  const approvers = view?.counted.approvals.map((a) => nameOf(a.userId)) ?? [];
  const requestGone =
    asked === undefined || standing === null || standing.stands
      ? null
      : `The release request from ${nameOf(asked.requestedBy)} no longer counts: ${standing.reason.replace(
          "{who}",
          nameOf(asked.requestedBy).replace(/ .*/, ""),
        )}, so the release has to be asked for again.`;
  const voided = (view?.voided ?? []).map((v) => {
    const known = users.find((u) => u.id === v.userId);
    const first = known?.name.replace(/ .*/, "") ?? "the person who gave it";
    const why = v.reason.replace("{who}", first);
    return `${known === undefined ? "An approval" : `${known.name}'s approval`} no longer counts: ${why}.`;
  });
  const actor = buildActor({
    user: person,
    users,
    approval: view?.counted,
    gate: gate.value,
    authorised,
    pending: awaitingVerification,
    can: (user, action) => can(user, action, { tenantId: ctx.tenantId, fileId }),
  });
  return {
    ok: true,
    model: {
      fileId,
      slug: fileSlug(file.address),
      address: file.address,
      status: statusOf(gate.value, {
        authorised,
        pending,
        hasInstructions,
        requested: approval !== undefined,
      }),
      canRelease: gate.value.decision.canRelease,
      authorised,
      alert:
        pending && email !== undefined
          ? {
              title: `${lender?.name ?? "The payoff lender"} sent new wire instructions`,
              body: `They arrived by email on ${shortDate(email.receivedAt.slice(0, 10))}, from ${email.fromAddress}. An emailed change is never trusted on its own. The verified instructions stay in place until you confirm the change by phone.`,
            }
          : null,
      payment: {
        payee: verified?.payeeName ?? lender?.name ?? "Payee not known",
        amount: total,
        note:
          total === "unknown"
            ? "The payoff letter has not been confirmed"
            : "Payoff to the lender, with interest to closing",
      },
      instructions: {
        rows: instructionRows(verified, requested, reEntered),
        onFileSource:
          verified === null
            ? "Nothing verified yet"
            : `Verified by phone, ${shortDate(verified.verifiedAt.slice(0, 10))}`,
        requestedSource:
          email === undefined
            ? "Payoff letter"
            : `Email, ${shortDate(email.receivedAt.slice(0, 10))}`,
        pending,
      },
      phones: phonesOnFile(file),
      callBack:
        state.callBack === null
          ? null
          : {
              by: nameOf(state.callBack.verifiedBy),
              phone: state.callBack.phoneDialed,
              counts: checks.some((c) => c.id === "call-back-verified" && c.status === "pass"),
            },
      checks,
      approvals: {
        requestedBy: approval === undefined ? null : nameOf(approval.requestedBy),
        required: approval?.requiredApprovers ?? 2,
        approvers,
        voided,
        requestGone,
      },
      actor,
      steps: buildSteps({
        checks,
        approval: view?.counted,
        authorised,
        callBack: state.callBack,
        pending,
      }),
    },
  };
}
