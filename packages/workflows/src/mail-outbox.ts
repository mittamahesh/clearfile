import { createHash } from "node:crypto";
import {
  can,
  type DraftMessage,
  markDraftSent,
  type Result,
  refuse,
  standingApprovals,
  type User,
} from "@clearfile/core";
import type { MailMessage, MailResult, RecipientPolicy } from "@clearfile/mail";
import { approveDraftOnly, type SendPeople } from "./chasing";
import type { MailRecord, MailState, WorkflowContext } from "./state";

/** What the app is set up to send with. It comes from the environment, never from a person. */
export interface MailRoute {
  /** The verified sender. */
  from: string;
  replyTo?: string;
  /** Who may be written to. */
  policy: RecipientPolicy;
}

/**
 * A fingerprint of exactly what a person approved: the recipient, the subject and the body. The
 * approval is bound to it, so a draft that changes afterwards is no longer what was approved.
 */
export function contentHash(draft: Pick<DraftMessage, "to" | "subject" | "body">): string {
  return createHash("sha256")
    .update(JSON.stringify(["clearfile-draft-v1", draft.to, draft.subject, draft.body]))
    .digest("hex");
}

export type MailPurpose = "chase-document" | "status-update";

/**
 * Why this draft is, or is not, the kind of message that may be mailed from here. Only a follow-up
 * the chasing step wrote can go: a request for a missing document, or the note to the manager when
 * it is badly late. Nothing else is ever mailed from this path. Null means it may be mailed.
 */
export function purposeOf(ctx: WorkflowContext, draftId: string): MailPurpose | null {
  for (const records of Object.values(ctx.ledger.chases)) {
    const found = records.find((record) => record.draftId === draftId);
    if (found !== undefined) return found.level === 3 ? "status-update" : "chase-document";
  }
  return null;
}

const BANK_WORDS =
  /\b(?:routing|aba|swift|iban)\b|\baccount\s*(?:number|no\.?|#)|\bwire\s+(?:transfer|the|funds|these|to)\b/i;
/** Nine or more digits in a row, with spaces, dashes and dots between groups: a bank number. */
const LONG_NUMBER = /\d(?:[ .-]?\d){8,}/;

export const PAYMENT_TEXT_MESSAGE =
  "The message looks like it holds bank or payment details. Those are never sent by email from here.";

/** Money gate and wire instructions never travel by this path, whatever a draft says it is. */
export function looksLikePaymentDetails(draft: Pick<DraftMessage, "subject" | "body">): boolean {
  // Dates and the ids the app prints (a file id holds a UUID) are digits too: two dates in a row, or
  // a UUID, must not look like one long number. Everything else is checked as written.
  const text = `${draft.subject}\n${draft.body}`
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, " ");
  return BANK_WORDS.test(text) || LONG_NUMBER.test(text);
}

export const NOT_ON_ITS_WAY = "This message is not waiting to be sent.";

function name(to: string): string {
  return to.split("<")[0]?.trim() || to;
}

/** The mail record for a draft, if one was ever made. */
export function mailRecordFor(ctx: WorkflowContext, draftId: string): MailRecord | undefined {
  return ctx.ledger.mail[draftId];
}

function change(
  ctx: WorkflowContext,
  record: MailRecord,
  actor: User,
  next: Partial<MailRecord> & { state: MailState },
  audit: { action: "mail.sending" | "mail.sent" | "mail.failed" | "mail.refused"; after: string },
): MailRecord {
  const updated: MailRecord = { ...record, ...next, at: ctx.deps.now() };
  ctx.ledger.mail[record.draftId] = updated;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: audit.action,
    subject: { type: "draft", id: record.draftId },
    before: record.state,
    after: audit.after,
  });
  return updated;
}

/**
 * Approves a draft and binds the approval to the exact words, so mail can be sent from it later
 * only if nothing changed. It sends nothing. Everything `approveDraftOnly` refuses is refused here.
 */
export function approveForSending(
  ctx: WorkflowContext,
  draftId: string,
  people: Pick<SendPeople, "requester" | "approver">,
): Result<DraftMessage> {
  const draft = ctx.store.drafts.get(ctx.tenantId, draftId);
  const hash = draft === undefined ? "" : contentHash(draft);
  const approved = approveDraftOnly(ctx, draftId, people, hash);
  if (!approved.ok) return approved;
  ctx.ledger.mail[draftId] = {
    draftId,
    state: "approved",
    contentHash: hash,
    approvedBy: people.approver.id,
    to: approved.value.to,
    attempts: 0,
    at: ctx.deps.now(),
  };
  return approved;
}

export type SendStart =
  | {
      ok: true;
      message: MailMessage;
      /** The recipient as drafted, with the name. */
      to: string;
    }
  /** `recorded`: the refusal was written to the workspace (and so needs saving). */
  | { ok: false; reason: string; recorded: boolean };

const stop = (reason: string, recorded = false): SendStart => ({ ok: false, reason, recorded });

/**
 * The step before the provider is asked, and the only way to get a message to send. It re-checks,
 * at this moment and not at approval: that the person may send, that the approval still counts
 * (the approver is still in the office and may still approve), that the draft is word for word
 * what was approved, that it is a follow-up the chasing step wrote and holds no payment details,
 * and that the address is one we may write to. Any "no" is saved as a refusal and nothing is sent.
 * On "yes" the attempt and its idempotency key are saved as `sending`; the caller must save the
 * workspace BEFORE asking the provider, so a second click or a retry finds `sending` and stops.
 */
export function startSend(
  ctx: WorkflowContext,
  actor: User,
  draftId: string,
  route: MailRoute,
): SendStart {
  const draft = ctx.store.drafts.get(ctx.tenantId, draftId);
  if (draft === undefined) return stop("That follow-up is no longer there.");
  const record = ctx.ledger.mail[draftId];
  if (draft.status === "sent" || record?.state === "sent") return stop("It was already sent.");
  if (record?.state === "sending" || record?.state === "unknown") {
    return stop(
      "It may already be on its way. Check the mail provider. It is never sent again on its own.",
    );
  }
  if (draft.status !== "approved") return stop("It has not been approved yet.");
  if (record === undefined) {
    return stop(
      "It was approved before sending was set up, so that approval cannot be used to send. Ask for a new follow-up.",
    );
  }
  const refuseAndKeep = (reason: string): SendStart => {
    change(
      ctx,
      record,
      actor,
      { state: "refused", reason },
      { action: "mail.refused", after: reason },
    );
    return stop(reason, true);
  };

  if (!can(actor, "draft:send", { tenantId: actor.tenantId })) {
    return refuseAndKeep(`A ${actor.role} cannot send.`);
  }
  const approval =
    draft.approvalId === undefined
      ? undefined
      : ctx.store.approvals.get(ctx.tenantId, draft.approvalId);
  if (approval === undefined || approval.status !== "approved") {
    return refuseAndKeep("There is no completed approval for this message.");
  }
  const hash = contentHash(draft);
  const bound = approval.approvals.map((given) => given.instructions);
  if (
    hash !== record.contentHash ||
    bound.length === 0 ||
    bound.some((b) => b !== record.contentHash)
  ) {
    return refuseAndKeep(
      "The message was changed after it was approved, so it was not sent. Ask for a new follow-up.",
    );
  }
  const standing = standingApprovals(ctx, approval, hash);
  if (standing.counting.length < approval.requiredApprovers) {
    return refuseAndKeep(
      "The approval no longer counts: the person who gave it is gone or may no longer approve. Someone else has to approve a new follow-up.",
    );
  }
  if (purposeOf(ctx, draftId) === null) {
    return refuseAndKeep(
      "Only a follow-up for a late document can be mailed from here. This one is not.",
    );
  }
  if (looksLikePaymentDetails(draft)) return refuseAndKeep(PAYMENT_TEXT_MESSAGE);
  const checked = route.policy.check(draft.to);
  if (!checked.ok) return refuseAndKeep(checked.reason);

  const attempt = record.attempts + 1;
  const key = `clearfile-${draftId}-${hash.slice(0, 16)}-${attempt}`;
  change(
    ctx,
    record,
    actor,
    { state: "sending", attempts: attempt, idempotencyKey: key, sentBy: actor.id },
    { action: "mail.sending", after: `attempt ${attempt} to ${checked.address}` },
  );
  return {
    ok: true,
    to: draft.to,
    message: {
      from: route.from,
      to: checked.address,
      subject: draft.subject,
      text: draft.body,
      ...(route.replyTo === undefined ? {} : { replyTo: route.replyTo }),
      idempotencyKey: key,
    },
  };
}

/**
 * Writes down what the provider answered, for an attempt that `startSend` saved as `sending`.
 * Only an accepted message makes the draft "sent". It has no effect outside the workspace, so a
 * lost save may run it again on newer data. An answer for anything not `sending` changes nothing.
 */
export function finishSend(
  ctx: WorkflowContext,
  actor: User,
  draftId: string,
  result: MailResult,
): Result<MailRecord> {
  const record = ctx.ledger.mail[draftId];
  const draft = ctx.store.drafts.get(ctx.tenantId, draftId);
  if (record === undefined || draft === undefined || record.state !== "sending") {
    return refuse(NOT_ON_ITS_WAY);
  }
  if (result.status === "accepted") {
    if (!markDraftSent(ctx, actor, draftId).ok) {
      // The provider has the message, so the record must say so, whatever has changed since.
      ctx.store.drafts.put(ctx.tenantId, { ...draft, status: "sent", sentAt: ctx.deps.now() });
      ctx.audit.record({
        tenantId: ctx.tenantId,
        actorId: actor.id,
        action: "draft.sent",
        subject: { type: "draft", id: draftId },
        before: draft.status,
        after: "sent",
      });
    }
    return {
      ok: true,
      value: change(
        ctx,
        record,
        actor,
        { state: "sent", providerId: result.messageId },
        {
          action: "mail.sent",
          after: `sent to ${name(record.to)}, provider id ${result.messageId}`,
        },
      ),
    };
  }
  const states = { rejected: "failed", refused: "refused", unknown: "unknown" } as const;
  const action = result.status === "refused" ? "mail.refused" : "mail.failed";
  const after = result.status === "unknown" ? `outcome unknown: ${result.reason}` : result.reason;
  return {
    ok: true,
    value: change(
      ctx,
      record,
      actor,
      { state: states[result.status], reason: result.reason },
      { action, after },
    ),
  };
}
