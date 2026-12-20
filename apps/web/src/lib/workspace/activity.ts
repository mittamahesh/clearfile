import { FIELDS_BY_KIND } from "@clearfile/ai";
import type { AuditEvent } from "@clearfile/core";
import { SYSTEM_ACTOR, type WorkflowContext } from "@clearfile/workflows";
import { prettyDates } from "../format";
import { STAGE_STEPS } from "../stages";
import { wallTime } from "./basics";
import { documentName } from "./documents";
import { actorName } from "./team";
import type { ActivityEntry, OvernightEvent } from "./types";

function addressOf(ctx: WorkflowContext, fileId: string | null): string {
  return fileId === null
    ? "no file"
    : (ctx.store.files.get(ctx.tenantId, fileId)?.address ?? "a file");
}

/** The file an audit event is about, or null when it is about the office as a whole. */
export function eventFileId(ctx: WorkflowContext, event: AuditEvent): string | null {
  const { type, id } = event.subject;
  const tenant = ctx.tenantId;
  switch (type) {
    case "file":
      return id;
    case "document":
      return ctx.store.documents.get(tenant, id)?.fileId ?? null;
    case "requirement":
      return ctx.store.requirements.get(tenant, id)?.fileId ?? null;
    case "draft":
      return ctx.store.drafts.get(tenant, id)?.fileId ?? null;
    case "queue-item":
      return ctx.store.queueItems.get(tenant, id)?.fileId ?? null;
    case "email":
      return ctx.ledger.inbox[id]?.fileId ?? null;
    case "approval": {
      const subject = ctx.store.approvals.get(tenant, id)?.subject;
      if (subject === undefined) return null;
      if (subject.type === "draft") return ctx.store.drafts.get(tenant, subject.id)?.fileId ?? null;
      return subject.type === "money-release" ? subject.id.replace("release:", "") : null;
    }
    default:
      return null;
  }
}

const stageName = (id: string | null): string =>
  STAGE_STEPS.find((step) => step.id === id)?.label ?? id ?? "";

function fieldText(ctx: WorkflowContext, event: AuditEvent): string {
  const reading = ctx.ledger.readings[event.subject.id];
  const match = /^(\w+) = ([\s\S]*)$/.exec(event.after ?? "");
  const key = match?.[1] ?? "";
  const label =
    FIELDS_BY_KIND[(reading?.aiKind ?? "") as keyof typeof FIELDS_BY_KIND]?.find(
      (def) => def.key === key,
    )?.label ?? key;
  return match === null
    ? "Entered a value."
    : `Entered ${label.toLowerCase()}: ${match[2] ?? ""}`.replace(/\s*$/, ".");
}

function readText(ctx: WorkflowContext, event: AuditEvent): string {
  const doc = ctx.store.documents.get(ctx.tenantId, event.subject.id);
  const reading = ctx.ledger.readings[event.subject.id];
  const upload = ctx.ledger.docMeta[event.subject.id]?.upload;
  let name = "a document";
  if (upload !== undefined) name = upload.fileName;
  else if (doc !== undefined) name = documentName(doc).toLowerCase();
  if (reading === undefined) return `Read the ${name}.`;
  const fields = Object.values(reading.fields);
  // A value a person entered later was not accepted by the reads, so it is not counted here.
  const accepted = fields.filter(
    (f) => f.value.status === "accepted" && f.resolvedBy === undefined,
  ).length;
  return `Read the ${name} three times. ${accepted} of ${fields.length} values were accepted.`;
}

/** A person's note as the end of a sentence: one full stop, never two. */
const sentence = (text: string): string => `${text.trim().replace(/[.\s]+$/, "")}.`;

/**
 * One plain sentence for an audit event. The actor is shown beside it, not inside it. The audit
 * trail keeps dates as 2027-01-16; a person reads them as the app's short date ("Jan 16").
 */
export function describeEvent(ctx: WorkflowContext, event: AuditEvent): string {
  return prettyDates(sentenceFor(ctx, event));
}

function sentenceFor(ctx: WorkflowContext, event: AuditEvent): string {
  const after = event.after ?? "";
  const fileId = eventFileId(ctx, event);
  switch (event.action) {
    case "file.opened":
      return "Opened the file.";
    case "file.stage-changed":
      return `Moved the file from ${stageName(event.before)} to ${stageName(event.after)}.`;
    case "checklist.built":
      return `Built the checklist: ${after}.`;
    case "document.uploaded": {
      const upload = ctx.ledger.docMeta[event.subject.id]?.upload;
      if (upload !== undefined) return `Uploaded ${upload.fileName}.`;
      return `Added a document to the file (${after.split(" added")[0]}).`;
    }
    case "document.read":
      return readText(ctx, event);
    case "document.unread":
      return "Nothing could be read from a document. Every value waits for a person.";
    case "file.details-from-contract":
      return `Filled in the file from its contract: ${after}.`;
    case "file.details-entered":
      return `Details entered by hand: ${after}.`;
    case "file.state-changed":
      return `Changed the state from ${event.before ?? "unknown"} to ${after}.`;
    case "document.field-resolved":
      return fieldText(ctx, event);
    case "requirement.satisfied":
      return `A requirement is satisfied: ${ctx.store.requirements.get(ctx.tenantId, event.subject.id)?.label ?? "a requirement"}.`;
    case "chase.drafted":
      return "Drafted a follow-up. It waits for a person to approve it.";
    case "draft.created":
      return `Wrote a draft ${after.replace(/^draft /, "")}.`;
    case "approval.requested":
      return `Asked for approval (${after.split(": ")[1] ?? "pending"}).`;
    case "approval.recorded":
      return `Approved (${after}).`;
    case "draft.approved":
      return "Approved a draft message.";
    case "draft.sent":
      // A message that went through a real mail provider has a mail record; the demo's does not.
      return ctx.ledger.mail[event.subject.id] === undefined
        ? `Marked a message as sent. This demo keeps a copy in an outbox.`
        : "Marked a message as sent, after the mail provider took it.";
    case "mail.sending":
      return `Asked the mail provider to send a follow-up (${after}).`;
    case "mail.sent":
      return `Sent a follow-up by email (${after}).`;
    case "mail.failed":
      return `A follow-up was not sent: ${after}`;
    case "mail.refused":
      return `A follow-up was held back: ${after}`;
    case "inbox.attached":
    case "inbox.held":
    case "inbox.needs-person":
      return `Sorted an email: ${after}.`;
    case "queue.raised":
      return `Asked a person to look: ${after.split(": ").slice(1).join(": ") || after}`;
    case "queue.resolved":
      return `Closed an item: ${after}`;
    case "money.call-back-recorded":
      return `Recorded a call-back: ${after}.`;
    case "money.instructions-verified":
      return `Verified new payment instructions: ${after}.`;
    // The money gate's own events (apps/web/src/features/money-gate/gate-commands.ts). Their names
    // are written here as text because the activity feed must not depend on a feature folder.
    case "money.release-authorised":
      return "Authorised the release of the payoff. The bank portal sends the funds.";
    case "money.call-back-noted":
      return after === ""
        ? "Added a note about the call."
        : `Noted from the call: ${sentence(after)}`;
    // Payoff details a person typed in (packages/workflows/src/payoff-details.ts). Their `after`
    // already says who entered them and never holds a whole account number.
    case "payoff.lender-entered":
      return `Payoff lender: ${after}.`;
    case "payoff.amount-entered":
      return `Payoff amount: ${after}.`;
    case "payoff.instructions-entered":
    case "payoff.instructions-accepted":
      return `Payment instructions. ${after}.`;
    case "contact.entered":
      return `Contact: ${after}.`;
    case "settlement.cure-credit-added":
      return `Added a credit: ${after}.`;
    case "settlement.signed-off":
      return `Settlement ${after}.`;
    case "resale.uploaded":
      return `Uploaded a resale package (${after}).`;
    case "resale.read":
      return `Read the resale package twice: ${after.split(": ").slice(1).join(": ")}.`;
    case "resale.value-entered":
      return `Entered a value in the resale package: ${after}.`;
    default:
      return `${event.action.replace(/[.-]/g, " ")} on ${addressOf(ctx, fileId)}.`;
  }
}

/** A file's own history, newest first. */
export function fileActivity(ctx: WorkflowContext, fileId: string, limit = 40): ActivityEntry[] {
  return ctx.audit
    .list(ctx.tenantId)
    .filter((event) => event.action !== "workspace.seeded" && eventFileId(ctx, event) === fileId)
    .map((event) => ({
      id: event.id,
      at: wallTime(event.at),
      actor: actorName(ctx, event.actorId),
      text: describeEvent(ctx, event),
    }))
    .reverse()
    .slice(0, limit);
}

/** What the assistant itself did, newest first, for the "Handled overnight" card. */
export function overnightEvents(ctx: WorkflowContext, limit = 5): OvernightEvent[] {
  const shown = new Set(["inbox.attached", "inbox.held", "inbox.needs-person", "document.read"]);
  return ctx.audit
    .list(ctx.tenantId)
    .filter((event) => event.actorId === SYSTEM_ACTOR && shown.has(event.action))
    .reverse()
    .slice(0, limit)
    .map((event) => {
      const fileId = eventFileId(ctx, event);
      const held = event.action === "inbox.held";
      const what = {
        "inbox.attached": "Matched an email",
        "inbox.held": "Held an email",
        "inbox.needs-person": "Passed an email to a person",
        "document.read": "Read a document",
      }[event.action];
      return {
        id: event.id,
        tone: held ? "danger" : fileId === null ? "info" : "clear",
        what: what ?? "Did a task",
        where: fileId === null ? "for a person to sort" : `for ${addressOf(ctx, fileId)}`,
        at: wallTime(event.at),
      };
    });
}
