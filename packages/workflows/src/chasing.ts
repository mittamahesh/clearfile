import { type DraftContext, draftMessage, type ModelTransport } from "@clearfile/ai";
import {
  approvalBlocker,
  approveDraft,
  can,
  createDraft,
  type DraftMessage,
  daysBetween,
  isUnknownClosing,
  markDraftSent,
  ok,
  type Requirement,
  type Result,
  recordApproval,
  refuse,
  requestApproval,
  type TitleFile,
  type User,
} from "@clearfile/core";
import { shortDate } from "./format";
import { raiseItem, today } from "./queue-sync";
import type { Sender } from "./sender";
import {
  type ChaseRecord,
  type Contact,
  type ContactKey,
  findUser,
  SYSTEM_ACTOR,
  type WorkflowContext,
} from "./state";

/** A requirement counts as "due soon" this many days before its due date. */
export const DUE_SOON_DAYS = 2;
/** At least this many days between two chases of the same requirement. */
export const COOLDOWN_DAYS = 2;
/** Up to this many days late is a first nudge; up to the next, a second request; then escalate. */
export const NUDGE_UNTIL_DAYS_LATE = 3;
export const SECOND_UNTIL_DAYS_LATE = 10;

export type ChaseLevel = 1 | 2 | 3;

export function chaseLevelFor(daysLate: number): ChaseLevel {
  if (daysLate <= NUDGE_UNTIL_DAYS_LATE) return 1;
  return daysLate <= SECOND_UNTIL_DAYS_LATE ? 2 : 3;
}

const CONTACT_BY_CODE: Record<string, ContactKey> = {
  "hoa-letter": "hoa",
  "payoff-letter": "payoffLender",
  "wire-instructions": "payoffLender",
  commitment: "titlePlant",
  "closing-disclosure": "lender",
  "lender-instructions": "lender",
  "escrow-instructions": "buyer",
};

/** Who holds the thing we are waiting for. */
export function contactKeyFor(req: Requirement): ContactKey {
  return CONTACT_BY_CODE[req.code] ?? "agent";
}

export interface ChaseResult {
  requirementId: string;
  fileId: string;
  level: ChaseLevel;
  draftId: string;
  to: string;
  source: "model" | "template";
}

export interface ChaseOptions {
  /** Only chase this file. */
  fileId?: string;
  /** Also draft a first request for requirements that are not due yet and were never asked for. */
  initialRequests?: boolean;
  author?: User;
  /**
   * Called for a requirement that is due for a chase but has nobody saved to write to, so no draft
   * could be made. Lets a screen say why nothing happened instead of saying nothing is late.
   */
  onNoContact?: (requirement: Requirement) => void;
}

function contactFor(ctx: WorkflowContext, fileId: string, key: ContactKey): Contact | undefined {
  return ctx.ledger.contacts[fileId]?.[key];
}

function lastSent(
  ctx: WorkflowContext,
  records: ChaseRecord[],
): { level: ChaseLevel; day: string } | null {
  for (const record of [...records].reverse()) {
    const draft = ctx.store.drafts.get(ctx.tenantId, record.draftId);
    if (draft?.status === "sent" && draft.sentAt !== undefined) {
      return { level: record.level, day: draft.sentAt.slice(0, 10) };
    }
  }
  return null;
}

/** The facts and the ask for one chase. Exported so recorded model answers can be keyed to it. */
export function buildChaseContext(
  ctx: WorkflowContext,
  file: TitleFile,
  req: Requirement,
  level: ChaseLevel,
  nowIso: string,
  author: User,
): DraftContext | null {
  const key = level === 3 ? "manager" : contactKeyFor(req);
  const contact = contactFor(ctx, file.id, key);
  if (contact === undefined) return null;
  const day = today(ctx, nowIso);
  const late = daysBetween(req.dueAt, day);
  const prior = lastSent(ctx, ctx.ledger.chases[req.id] ?? []);
  const asked =
    prior === null ? [] : [`We first asked ${daysBetween(prior.day, day)} days ago (${prior.day})`];
  // A closing date nobody has settled is a placeholder: never print it, say it is not set.
  const closing = isUnknownClosing(file.closingDate) ? null : shortDate(file.closingDate);
  const facts = [
    `Property: ${file.address}`,
    `Needed: ${req.label}`,
    `Due: ${req.dueAt}`,
    `Closing: ${closing === null ? "not set yet" : file.closingDate}`,
    ...(late > 0 ? [`Days overdue: ${late}`] : []),
    ...asked,
  ];
  const ask = [
    `Please send the ${req.label.toLowerCase()} for ${file.address}. We need it by ${shortDate(req.dueAt)}.`,
    closing === null
      ? `Second request: we still do not have the ${req.label.toLowerCase()} for ${file.address}. The closing date is not set yet. Please send it today.`
      : `Second request: we still do not have the ${req.label.toLowerCase()} for ${file.address}. Closing is ${closing}, so please send it today.`,
    closing === null
      ? `Escalation for the manager: ${req.label} for ${file.address} is ${late} days overdue after two requests, and the closing date is not set yet. Please step in or call the other side.`
      : `Escalation for the manager: ${req.label} for ${file.address} is ${late} days overdue after two requests, and closing is ${closing}. Please step in or call the other side.`,
  ][level - 1] as string;
  return {
    fileId: file.id,
    purpose: level === 3 ? "status-update" : "chase-document",
    tenantName: ctx.store.tenants.get(ctx.tenantId)?.name ?? "Title company",
    senderName: author.name,
    recipient: { ...contact },
    facts,
    ask,
  };
}

/** The level to draft now for a requirement, or null when nothing should be drafted. */
function nextLevel(
  ctx: WorkflowContext,
  req: Requirement,
  daysLate: number,
  initial: boolean,
  day: string,
): ChaseLevel | null {
  const records = ctx.ledger.chases[req.id] ?? [];
  const open = records.some(
    (r) => ctx.store.drafts.get(ctx.tenantId, r.draftId)?.status !== "sent",
  );
  if (open) return null;
  const prior = lastSent(ctx, records);
  if (prior === null) return daysLate >= -DUE_SOON_DAYS || initial ? chaseLevelFor(daysLate) : null;
  if (prior.level === 3 || daysBetween(prior.day, day) < COOLDOWN_DAYS) return null;
  return Math.min(3, Math.max(chaseLevelFor(daysLate), prior.level + 1)) as ChaseLevel;
}

/**
 * Drafts a follow-up for every open requirement that is overdue or due soon, to whoever holds
 * the document. At most one open draft exists per requirement, and the level rises with
 * lateness: first nudge, second request, then an escalation to the manager. Drafts are only
 * drafts: they go out through `approveAndMarkSent` after a person approves them.
 */
export async function runChasing(
  ctx: WorkflowContext,
  nowIso: string,
  transport: ModelTransport,
  options: ChaseOptions = {},
): Promise<ChaseResult[]> {
  const author = options.author ?? findUser(ctx, "processor");
  if (author === undefined) return [];
  const day = today(ctx, nowIso);
  const results: ChaseResult[] = [];
  for (const file of ctx.store.files.list(ctx.tenantId)) {
    if (file.stage === "post-closing" || (options.fileId && options.fileId !== file.id)) continue;
    const documents = ctx.store.documents.list(ctx.tenantId).filter((d) => d.fileId === file.id);
    const requirements = ctx.store.requirements
      .list(ctx.tenantId)
      .filter((r) => r.fileId === file.id);
    for (const req of requirements) {
      const haveIt = documents.some((d) => d.kind === req.documentKind);
      if (req.status !== "open" || req.documentKind === null || haveIt) continue;
      const level = nextLevel(
        ctx,
        req,
        daysBetween(req.dueAt, day),
        options.initialRequests === true,
        day,
      );
      if (level === null) continue;
      const context = buildChaseContext(ctx, file, req, level, nowIso, author);
      if (context === null) {
        options.onNoContact?.(req);
        continue;
      }
      const written = await draftMessage(context, transport);
      const saved = createDraft(ctx, author, {
        fileId: file.id,
        to: `${context.recipient.name} <${context.recipient.email}>`,
        subject: written.subject,
        body: written.body,
      });
      if (!saved.ok) continue;
      const record: ChaseRecord = {
        requirementId: req.id,
        level,
        draftId: saved.value.id,
        createdAt: ctx.deps.now(),
      };
      ctx.ledger.chases[req.id] = [...(ctx.ledger.chases[req.id] ?? []), record];
      ctx.audit.record({
        tenantId: ctx.tenantId,
        actorId: SYSTEM_ACTOR,
        action: "chase.drafted",
        subject: { type: "requirement", id: req.id },
        before: null,
        after: `level ${level} draft ${saved.value.id}, waiting for approval`,
      });
      if (level === 3) {
        raiseItem(ctx, {
          id: `queue:chase:${req.id}`,
          fileId: file.id,
          reason: `Escalation: ${req.label} is still missing after two requests. A draft to the manager is ready.`,
          severity: "high",
          owner: "manager",
          dueAt: req.dueAt,
          source: { type: "requirement", id: req.id },
        });
      }
      results.push({
        requirementId: req.id,
        fileId: file.id,
        level,
        draftId: saved.value.id,
        to: saved.value.to,
        source: written.source,
      });
    }
  }
  return results;
}

export interface SendPeople {
  /** Asks for the approval. Cannot be the approver. */
  requester: User;
  approver: User;
  /** Marks the draft sent. Needs the right to send. */
  sender: User;
}

/**
 * What would refuse this approval, said before anything is written. The steps below each write
 * to the store and the audit log, and the audit log can never be taken back, so a refusal that
 * is already certain (the writer approving their own draft, a role that may not, a draft that is
 * gone or no longer a draft) must not start them.
 */
function refusalBeforeApproving(
  ctx: WorkflowContext,
  draftId: string,
  people: Pick<SendPeople, "requester" | "approver">,
): string | null {
  const draft = ctx.store.drafts.get(people.approver.tenantId, draftId);
  if (draft === undefined) return "Draft not found";
  if (draft.status !== "draft") return `Draft is already ${draft.status}`;
  return approvalBlocker(people.requester, people.approver, "draft");
}

/**
 * Asks for the approval, records it and links it to the draft. The draft is then `approved` and
 * still not sent. Any refusal along the way stops the chain and the draft stays a draft.
 */
export function approveDraftOnly(
  ctx: WorkflowContext,
  draftId: string,
  people: Pick<SendPeople, "requester" | "approver">,
  /** What the approver approved, when it must stay fixed (the hash of the words, for mail). */
  boundTo?: string,
): Result<DraftMessage> {
  const blocked = refusalBeforeApproving(ctx, draftId, people);
  if (blocked !== null) return refuse(blocked);
  const asked = requestApproval(ctx, people.requester, { type: "draft", id: draftId }, 1);
  if (!asked.ok) return refuse(asked.reason);
  const approved = recordApproval(ctx, people.approver, asked.value.id, boundTo);
  if (!approved.ok) return refuse(approved.reason);
  return approveDraft(ctx, people.approver, draftId, asked.value.id);
}

/**
 * The only path from draft to "sent": request approval, record it, link it to the draft, mark
 * the draft sent, then hand it to the `Sender`. With the demo's `OutboxSender` nothing leaves
 * the machine. Any refusal along the way stops the chain and the draft stays a draft.
 */
export async function approveAndMarkSent(
  ctx: WorkflowContext,
  draftId: string,
  people: SendPeople,
  sender: Sender,
): Promise<Result<DraftMessage>> {
  // Everything that can be known to fail is checked before the first write, so a refusal at the
  // end (a sender who may not send) cannot leave an approval and its audit entries behind.
  const blocked = refusalBeforeApproving(ctx, draftId, people);
  if (blocked !== null) return refuse(blocked);
  if (!can(people.sender, "draft:send", { tenantId: people.sender.tenantId })) {
    return refuse(`A ${people.sender.role} cannot send`);
  }
  const linked = approveDraftOnly(ctx, draftId, people);
  if (!linked.ok) return refuse(linked.reason);
  const sent = markDraftSent(ctx, people.sender, draftId);
  if (!sent.ok) return refuse(sent.reason);
  await sender.send({
    draftId,
    fileId: sent.value.fileId,
    to: sent.value.to,
    subject: sent.value.subject,
    body: sent.value.body,
  });
  return ok(sent.value);
}

/** Drafts waiting for a person: created, not yet sent. */
export function openDrafts(ctx: WorkflowContext): DraftMessage[] {
  return ctx.store.drafts.list(ctx.tenantId).filter((d) => d.status !== "sent");
}
