import type { Role, User } from "@clearfile/core";
import { can, verifyChain } from "@clearfile/core";
import { getEmail, listEmails } from "@clearfile/fixtures";
import {
  approveAndMarkSent,
  approveDraftOnly,
  type DemoRuntime,
  fixtureMail,
  openDrafts,
  processDocument,
  processInbound,
  resolveField,
  resolveQueueItem,
  resolveReview,
  runChasing,
  startFile,
  uploadDocument,
} from "@clearfile/workflows";
import { plural } from "../format";
import { MAIL_NOT_SET_UP_MESSAGE } from "../mail-config";
import { isReadable } from "./documents";
import { ROLE_LABEL } from "./team";

export type ActionResult = { ok: boolean; message: string };

const done = (message: string): ActionResult => ({ ok: true, message });
const refused = (message: string): ActionResult => ({ ok: false, message });

/** The sample contract the intake screen reads, and the file it belongs to. */
export const SAMPLE_CONTRACT = { fileId: "file-310-birch", documentId: "doc-contract-birch" };

function note(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
}

/** A person closes a queue item and says why. The note goes on the audit trail. */
export function closeQueueItem(
  rt: DemoRuntime,
  actor: User,
  itemId: string,
  text: string,
): ActionResult {
  const result = resolveQueueItem(rt.ctx, actor, itemId, text);
  return result.ok ? done("Closed. Your note is on the audit trail.") : refused(result.reason);
}

/** A person marks a review flag (payoff over the estimate, expiry) as checked, with a note. */
export function markFlagReviewed(
  rt: DemoRuntime,
  actor: User,
  queueItemId: string,
  text: string,
): ActionResult {
  const result = resolveReview(rt.ctx, actor, queueItemId, text);
  return result.ok
    ? done("Marked as checked. Your note is on the audit trail.")
    : refused(result.reason);
}

/** A person chooses or enters a value the reads could not settle. A note is required. */
export function resolveFieldValue(
  rt: DemoRuntime,
  actor: User,
  input: { documentId: string; field: string; value: string; note: string },
): ActionResult {
  const why = note(input.note);
  if (why === null) return refused("Add a short note on why you chose this value.");
  const result = resolveField(rt.ctx, actor, input.documentId, input.field, input.value, why);
  return result.ok
    ? done("Saved. The value is yours now, with your note on the audit trail.")
    : refused(result.reason);
}

/** Reads a document three times. A person asks for it; the assistant does the reading. */
export async function readDocumentNow(
  rt: DemoRuntime,
  actor: User,
  documentId: string,
): Promise<ActionResult> {
  const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, documentId);
  if (doc === undefined) return refused("That document is not on a file.");
  if (!can(actor, "requirement:update", { tenantId: rt.ctx.tenantId, fileId: doc.fileId })) {
    return refused(
      `A ${ROLE_LABEL[actor.role].toLowerCase()} cannot ask for a document to be read.`,
    );
  }
  const read = await processDocument(rt.ctx, documentId, rt.transport);
  if (!read.ok) return refused(read.reason);
  const fields = Object.values(read.value.fields);
  const accepted = fields.filter((f) => f.value.status === "accepted").length;
  return done(
    `Read three times. ${accepted} of ${fields.length} values accepted, the rest wait for you.`,
  );
}

/** Asks the chasing engine for follow-ups now. They are drafts; a person approves each one. */
export async function runChasingNow(
  rt: DemoRuntime,
  actor: User,
  fileId?: string,
): Promise<ActionResult> {
  if (!can(actor, "draft:create", { tenantId: rt.ctx.tenantId })) {
    return refused(`A ${ROLE_LABEL[actor.role].toLowerCase()} cannot draft messages.`);
  }
  const noContact: string[] = [];
  const made = await runChasing(rt.ctx, rt.ctx.deps.now(), rt.transport, {
    author: actor,
    ...(fileId === undefined ? {} : { fileId }),
    onNoContact: (requirement) => noContact.push(requirement.id),
  });
  // A late item with nobody saved to write to cannot be drafted: say so, never "all followed up".
  const nobody = (n: number) =>
    `No contact is saved for who holds ${plural(n, "item")} that need${n === 1 ? "s" : ""} chasing, so there is nobody to write to yet.`;
  if (made.length === 0) {
    return noContact.length === 0
      ? done("Nothing to chase right now. Every late item already has a follow-up.")
      : done(`Nothing was drafted. ${nobody(noContact.length)}`);
  }
  return done(
    `Drafted ${plural(made.length, "follow-up")}. Nothing is sent until someone else approves.${
      noContact.length === 0 ? "" : ` ${nobody(noContact.length)}`
    }`,
  );
}

/**
 * Approves a drafted follow-up. In the demo it goes through the outbox; in a live office with no
 * mail set up it is only approved. Two different people are needed:
 * whoever wrote the draft asks, and the person acting now approves. The same person is refused.
 */
export async function approveFollowUp(
  rt: DemoRuntime,
  actor: User,
  draftId: string,
  /** Why a live office cannot send (see lib/mail-config.ts). */
  cannotSend: string = MAIL_NOT_SET_UP_MESSAGE,
): Promise<ActionResult> {
  const draft = openDrafts(rt.ctx).find((d) => d.id === draftId && d.status === "draft");
  if (draft === undefined) return refused("That follow-up is no longer waiting for approval.");
  const requester = rt.ctx.store.users.get(rt.ctx.tenantId, draft.createdBy);
  if (requester === undefined)
    return refused("The person who wrote this draft is not on the team.");
  const name = draft.to.split("<")[0]?.trim() ?? draft.to;
  if (rt.workspace === "live") {
    // This office is not set up to mail (or only partly). The approval is real and is kept; the
    // message stays here as approved, and is never marked sent. Where mail is set up, approving
    // goes through lib/send-follow-up.ts instead.
    const approved = approveDraftOnly(rt.ctx, draftId, { requester, approver: actor });
    if (approved.ok) {
      return done(
        `Approved. It was not sent. ${cannotSend} The message to ${name} stays here, approved.`,
      );
    }
    return refused(
      requester.id === actor.id
        ? `${approved.reason}. ${requester.name} wrote this draft, so someone else has to approve it.`
        : approved.reason,
    );
  }
  const sent = await approveAndMarkSent(
    rt.ctx,
    draftId,
    { requester, approver: actor, sender: actor },
    rt.outbox,
  );
  if (sent.ok) {
    return done(
      `Approved and sent to ${name}. This demo keeps a copy in the outbox instead of mailing it.`,
    );
  }
  return refused(
    requester.id === actor.id
      ? `${sent.reason}. ${requester.name} wrote this draft, so someone else has to approve it. Switch the person you are acting as.`
      : sent.reason,
  );
}

/** The checklist builds itself from the confirmed contract. */
export function startFileNow(rt: DemoRuntime, actor: User, fileId: string): ActionResult {
  const started = startFile(rt.ctx, actor, fileId);
  return started.ok
    ? done(`The file is started. The checklist has ${plural(started.value.length, "requirement")}.`)
    : refused(started.reason);
}

/** The sample files and mail are for the demo. They never go into a live office's workspace. */
export const DEMO_ONLY_MESSAGE = "This is a demo tool. It is not available in a live workspace.";

/** Gives the intake screen a contract to read: the sample is attached and read once. */
export async function readSampleContract(rt: DemoRuntime, actor: User): Promise<ActionResult> {
  if (rt.workspace === "live") return refused(DEMO_ONLY_MESSAGE);
  const { fileId, documentId } = SAMPLE_CONTRACT;
  if (rt.ctx.store.documents.get(rt.ctx.tenantId, documentId) === undefined) {
    const sample = fixtureMail("email-birch-contract").attachments.find((a) => a.id === documentId);
    if (sample === undefined) return refused("The sample contract is missing.");
    const added = uploadDocument(rt.ctx, actor, fileId, sample);
    if (!added.ok) return refused(added.reason);
  }
  if (rt.ctx.ledger.readings[documentId] === undefined) {
    const read = await processDocument(rt.ctx, documentId, rt.transport);
    if (!read.ok) return refused(read.reason);
  }
  return done("The assistant read the contract three times. Check what it found.");
}

/** The fixture emails a person can feed in, with whether each already arrived. */
export function inboundChoices(
  rt: DemoRuntime,
): { id: string; subject: string; from: string; arrived: boolean }[] {
  return listEmails().map((mail) => ({
    id: mail.id,
    subject: mail.subject,
    from: mail.from.address,
    arrived: rt.ctx.ledger.inbox[mail.id] !== undefined,
  }));
}

/**
 * Feeds one fixture email through the inbox agent, which can only classify and attach. Documents
 * that arrive with it are then read, so the person sees the whole path.
 */
export async function simulateInbound(
  rt: DemoRuntime,
  actor: User,
  emailId: string,
): Promise<ActionResult> {
  if (rt.workspace === "live") return refused(DEMO_ONLY_MESSAGE);
  if (actor.role === "client") return refused("A client link cannot feed the inbox.");
  if (listEmails().every((mail) => mail.id !== emailId))
    return refused("That email is not in the demo set.");
  if (rt.ctx.ledger.inbox[emailId] !== undefined) return refused("That email already arrived.");
  const mail = fixtureMail(emailId);
  const record = await processInbound(rt.ctx, mail, rt.transport);
  let read = 0;
  if (record.fileId !== null) {
    for (const attachment of mail.attachments) {
      const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, attachment.id);
      if (doc === undefined || !isReadable(doc)) continue;
      if ((await processDocument(rt.ctx, doc.id, rt.transport)).ok) read += 1;
    }
  }
  const subject = getEmail(emailId).subject;
  const where = {
    attached: "matched to a file",
    held: "held for a person",
    "needs-person": "passed to a person",
  }[record.outcome];
  return done(
    `"${subject}" was ${where}.${read > 0 ? ` ${plural(read, "document")} read.` : ""} Nothing was sent.`,
  );
}

/** Walks the audit chain. Needs the right to read the audit trail. */
export function verifyAudit(rt: DemoRuntime, actor: User): ActionResult {
  if (!can(actor, "audit:read", { tenantId: rt.ctx.tenantId })) {
    return refused(
      `A ${ROLE_LABEL[actor.role].toLowerCase()} cannot check the audit trail. Switch to Closer or Manager.`,
    );
  }
  const events = rt.ctx.audit.list(rt.ctx.tenantId);
  const checked = verifyChain(events);
  return checked.ok
    ? done(
        `The audit chain is intact. All ${events.length} events link to the one before, and none was edited or removed.`,
      )
    : refused(`The audit chain is broken at event ${checked.index + 1}: ${checked.reason}.`);
}

export const STAFF_ROLES: readonly Role[] = ["processor", "closer", "manager"];
