import { type DraftMessage, isUnknownClosing } from "@clearfile/core";
import { parseMoney } from "@clearfile/rules";
import {
  buildFacts,
  buildSettlement,
  CONTACT_LABELS,
  checkResale,
  type DocumentReading,
  evaluateFileRelease,
  readingOf,
  resaleOf,
  type WorkflowContext,
} from "@clearfile/workflows";
import { fileSlug } from "../file-resolve";
import { wallTime } from "../workspace/basics";
import { documentsOf } from "../workspace/documents";
import { approverFor } from "../workspace/queue-model";
import { readSchedule } from "./schedule";
import type {
  BriefInput,
  Draft,
  FieldRead,
  Reading,
  ReadingKind,
  ReleaseCheck,
  Req,
  ResaleInput,
} from "./types";

const KINDS: readonly ReadingKind[] = [
  "purchase-contract",
  "commitment",
  "lien-search-report",
  "municipal-search-response",
  "tax-bill",
  "payoff-letter",
  "hoa-statement",
];

function readingFrom(r: DocumentReading): Reading {
  const fields: Record<string, FieldRead> = {};
  for (const [key, field] of Object.entries(r.fields)) {
    const v = field.value;
    fields[key] = {
      status: v.status,
      value: v.value === null ? null : String(v.value),
      quote: v.quote === "" ? null : v.quote,
      page: v.page,
    };
  }
  return { documentId: r.documentId, fields };
}

function lastAsked(ctx: WorkflowContext, requirementId: string): string | null {
  const sent = (ctx.ledger.chases[requirementId] ?? [])
    .map((record) => ctx.store.drafts.get(ctx.tenantId, record.draftId))
    .filter((draft) => draft?.status === "sent" && draft.sentAt !== undefined)
    .map((draft) => wallTime(draft?.sentAt ?? "").slice(0, 10));
  return sent.at(-1) ?? null;
}

function requirementsOf(ctx: WorkflowContext, fileId: string): Req[] {
  const docs = documentsOf(ctx, fileId);
  return ctx.store.requirements
    .list(ctx.tenantId)
    .filter((r) => r.fileId === fileId)
    .map((r) => ({
      code: r.code,
      label: r.label,
      open: r.status === "open",
      received: r.documentKind !== null && docs.some((d) => d.kind === r.documentKind),
      dueAt: r.dueAt,
      ownerRole: r.ownerRole,
      askedOn: lastAsked(ctx, r.id),
    }));
}

function recipientOf(ctx: WorkflowContext, fileId: string, draft: DraftMessage): string {
  const name = draft.to.split("<")[0]?.trim() || draft.to;
  const contacts = Object.entries(ctx.ledger.contacts[fileId] ?? {});
  const hit = contacts.find(([, c]) => c !== undefined && draft.to.includes(c.email));
  const label = hit === undefined ? null : CONTACT_LABELS[hit[0] as keyof typeof CONTACT_LABELS];
  return label === null || label === undefined ? name : `${name} (${label})`;
}

/** Drafts waiting for a second person, each with the requirement it chases. */
function draftsOf(ctx: WorkflowContext, fileId: string): Draft[] {
  const chased = new Map<string, string>();
  for (const [requirementId, records] of Object.entries(ctx.ledger.chases)) {
    for (const record of records) chased.set(record.draftId, requirementId);
  }
  const requirements = ctx.store.requirements.list(ctx.tenantId);
  return ctx.store.drafts
    .list(ctx.tenantId)
    .filter((d) => d.fileId === fileId && d.status === "draft")
    .map((d) => {
      const requirementId = chased.get(d.id);
      return {
        id: d.id,
        to: d.to,
        recipient: recipientOf(ctx, fileId, d),
        subject: d.subject,
        body: d.body,
        requirementCode: requirements.find((r) => r.id === requirementId)?.code ?? null,
        writtenBy: ctx.store.users.get(ctx.tenantId, d.createdBy)?.name ?? "Someone",
        approver: approverFor(ctx, d)?.name ?? null,
      };
    });
}

const centsOf = (value: string | null): number | null => {
  const parsed = value === null ? null : parseMoney(value);
  return parsed?.ok ? parsed.value : null;
};

function resaleInput(ctx: WorkflowContext, fileId: string, today: string, closing: string | null) {
  const record = resaleOf(ctx, fileId);
  if (record === undefined) return null;
  const facts = buildFacts(record);
  const checks = checkResale(facts, record.pages, { today, closingDate: closing });
  const cert = facts.certificate;
  const total = cert.total_due_unpaid;
  const regular = cert.regular_assessment_amount;
  const special = cert.special_assessment;
  const input: ResaleInput = {
    certificateSeen: checks.certificateSeen,
    totalDue: {
      cents: centsOf(total?.value ?? null),
      quote: total?.quote ?? null,
      page: total?.page ?? null,
    },
    regular: {
      cents: centsOf(regular?.value ?? null),
      period: cert.regular_assessment_period?.value ?? null,
      quote: regular?.quote ?? null,
      page: regular?.page ?? null,
    },
    special: {
      text: special?.value ?? null,
      quote: special?.quote ?? null,
      page: special?.page ?? null,
    },
    transferFeeTotalCents: checks.transferFees.totalCents,
    transferFeeReason: checks.transferFees.reason,
    flags: checks.flags.map((f) => ({
      code: f.code,
      severity: f.severity,
      title: f.title,
      detail: f.detail,
    })),
  };
  return input;
}

/**
 * Gathers what the brief reads, from the workspace as it is. It reads only: the release check is
 * asked only for a file that has payment instructions, so building a brief never creates any.
 */
export function gatherBriefInput(
  ctx: WorkflowContext,
  fileId: string,
  options: { today: string; live: boolean },
): BriefInput | null {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  const settlement = buildSettlement(ctx, fileId);
  if (file === undefined || !settlement.ok) return null;
  const closing = isUnknownClosing(file.closingDate) ? null : file.closingDate.slice(0, 10);
  const readings: BriefInput["readings"] = {};
  for (const kind of KINDS) {
    const found = readingOf(ctx, fileId, kind);
    if (found !== undefined) readings[kind] = readingFrom(found);
  }
  const commitment = readings.commitment;
  const commitmentDoc =
    commitment === undefined
      ? undefined
      : documentsOf(ctx, fileId).find((d) => d.id === commitment.documentId);
  const flags = Object.values(ctx.ledger.flags).filter(
    (f) => f.fileId === fileId && f.code === "payoff-variance",
  );
  const flag =
    flags.find((f) => ctx.ledger.resolvedQueue[`queue:${f.id}`] === undefined) ?? flags.at(-1);
  const state = ctx.ledger.instructions[fileId];
  const hasInstructions =
    state !== undefined && (state.requested !== null || state.verified !== null);
  const release = hasInstructions ? evaluateFileRelease(ctx, fileId) : null;
  const lender =
    file.parties.find((p) => p.role === "payoffLender") ??
    file.parties.find((p) => p.role === "lender");
  const last4 = (account: string | undefined): string | null =>
    account === undefined || account === "" ? null : account.slice(-4);
  return {
    fileId,
    slug: fileSlug(file.address),
    today: options.today,
    closingDate: closing,
    stage: file.stage,
    started: file.stage !== "intake",
    live: options.live,
    readings,
    requirements: requirementsOf(ctx, fileId),
    schedule:
      commitment === undefined || commitmentDoc === undefined
        ? null
        : readSchedule(commitment.documentId, commitmentDoc.pages),
    payoff: settlement.value.payoff,
    clock: settlement.value.clock,
    varianceFlag:
      flag === undefined
        ? null
        : {
            open: ctx.ledger.resolvedQueue[`queue:${flag.id}`] === undefined,
            documentId: flag.documentId,
          },
    instructions: hasInstructions
      ? {
          hasRequested: state.requested !== null,
          hasVerified: state.verified !== null,
          changePending: state.changePending,
          requestedLastFour: last4(state.requested?.accountNumber),
          verifiedLastFour: last4(state.verified?.accountNumber),
          lenderPhone: lender?.phone ?? null,
        }
      : null,
    release:
      release === null || !release.ok
        ? null
        : {
            canRelease: release.value.decision.canRelease,
            checks: release.value.decision.checks.map(
              (c): ReleaseCheck => ({
                ...c,
                nextStep: release.value.open.find((o) => o.check.name === c.name)?.nextStep ?? "",
              }),
            ),
          },
    resale: resaleInput(ctx, fileId, options.today, closing),
    drafts: draftsOf(ctx, fileId),
  };
}
