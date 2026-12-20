import {
  type ExtractedValue as AiValue,
  type DocumentReadResult,
  type KindFailure,
  type ModelTransport,
  readDocument,
} from "@clearfile/ai";
import {
  checkExtraction,
  type Document,
  type ExtractedValue,
  ok,
  type PaymentInstructions,
  type Result,
  refuse,
} from "@clearfile/core";
import { aiKindOf, toDocumentInput } from "./adapters";
import { syncFileFromContract } from "./contract-sync";
import { acceptedValue, reviewFlagsFor } from "./document-checks";
import { raiseItem, syncQueue } from "./queue-sync";
import { flagQueueId, refreshRequirement } from "./requirements";
import {
  type DocumentReading,
  type FieldReading,
  instructionsFor,
  type ReviewFlag,
  SYSTEM_ACTOR,
  type WorkflowContext,
} from "./state";
import { holdForPerson } from "./uploads";

/** Shown on a document when the type check says it is not the kind the person chose. */
export const TYPE_MISMATCH_MESSAGE =
  "This looks like a different kind of document than you chose, so nothing was read. Choose the right kind and upload again.";
/**
 * Shown when the type check itself failed. A document whose kind is not confirmed is not read. The
 * sentence says what happened: the service failed (this one), the document was too long, the
 * answer was cut off, took too long, or could not be understood.
 */
export const TYPE_UNCHECKED_MESSAGE =
  "We could not check what kind of document this is, so nothing was read. Try uploading it again.";

const UNCHECKED_BY_FAILURE: Record<KindFailure, string> = {
  service: TYPE_UNCHECKED_MESSAGE,
  "too-long":
    "This document is too long for the assistant to check what kind it is, so nothing was read. Split it into smaller PDFs and drop them again.",
  "cut-off":
    "The assistant ran out of room before it said what kind of document this is, so nothing was read. Try uploading it again.",
  "timed-out":
    "The assistant took too long to say what kind of document this is, so nothing was read. Try uploading it again.",
  "not-understood":
    "The assistant's answer about what kind of document this is could not be understood, so nothing was read. Try uploading it again.",
};

/** The sentence for a failed type check, by why it failed. */
export const uncheckedMessage = (failure: KindFailure | undefined): string =>
  UNCHECKED_BY_FAILURE[failure ?? "service"];

export type ProcessOptions = {
  /** Ask the model what the document is first. If it is not the chosen kind, nothing is read. */
  checkKind?: boolean;
};

/** Core's contract for one value. Anything not proven by all three reads is not accepted. */
export function toCoreValue(doc: Document, ai: AiValue): ExtractedValue {
  const proven =
    ai.status === "accepted" && ai.value !== null && ai.quote !== null && ai.page !== null;
  const value: ExtractedValue = proven
    ? { value: ai.value, quote: ai.quote ?? "", page: ai.page ?? 1, status: "accepted" }
    : {
        value: null,
        quote: ai.quote ?? "",
        page: Math.max(1, ai.page ?? 1),
        status: ai.status === "needs-human" ? "needs-human" : "unknown",
      };
  return checkExtraction(doc, value);
}

function toReading(
  ctx: WorkflowContext,
  doc: Document,
  aiKind: string,
  result: DocumentReadResult,
): DocumentReading {
  const fields: Record<string, FieldReading> = {};
  for (const [key, ai] of Object.entries(result.fields)) {
    fields[key] = { ai, value: toCoreValue(doc, ai) };
  }
  return {
    documentId: doc.id,
    fileId: doc.fileId,
    aiKind,
    readAt: ctx.deps.now(),
    fields,
    reads: result.reads,
  };
}

function raiseFlags(ctx: WorkflowContext, reading: DocumentReading): void {
  const file = ctx.store.files.get(ctx.tenantId, reading.fileId);
  if (file === undefined) return;
  const drafts = reviewFlagsFor(reading, ctx.ledger.facts[file.id], file.closingDate);
  for (const draft of drafts) {
    const flag: ReviewFlag = {
      id: `flag:${reading.documentId}:${draft.code}`,
      fileId: file.id,
      documentId: reading.documentId,
      ...draft,
    };
    ctx.ledger.flags[flag.id] = flag;
    if (ctx.ledger.resolvedQueue[flagQueueId(flag)] !== undefined) continue;
    raiseItem(ctx, {
      id: flagQueueId(flag),
      fileId: flag.fileId,
      reason: flag.reason,
      severity: flag.severity,
      owner: flag.owner,
      source: { type: "conflict", id: flag.id },
    });
  }
}

const sameWire = (a: PaymentInstructions | null, b: PaymentInstructions): boolean =>
  a !== null &&
  a.payeeName === b.payeeName &&
  a.routingNumber === b.routingNumber &&
  a.accountNumber === b.accountNumber;

/**
 * A wire-instructions document sets what we are being asked to pay. It never verifies it. Every
 * time the ask changes (a second change included), the change moment moves to now, so a call made
 * about an earlier ask never counts for this one: a person has to call again after it.
 */
function applyWireInstructions(ctx: WorkflowContext, reading: DocumentReading): void {
  const state = instructionsFor(ctx, reading.fileId);
  const previous = state.requested;
  const payee = acceptedValue(reading, "beneficiary_name");
  const routing = acceptedValue(reading, "routing_number");
  const last4 = acceptedValue(reading, "account_last_four");
  if (payee === null || routing === null || last4 === null) {
    // A missing or smudged value is never filled in: the release stays held.
    state.requested = null;
    state.changePending = state.verified !== null;
    if (previous !== null) state.changedAt = ctx.deps.now();
    return;
  }
  state.requested = { payeeName: payee, routingNumber: routing, accountNumber: `****${last4}` };
  const verified = state.verified;
  // A document only gives the last four digits. If what was verified was typed in full, the last
  // four cannot show that it is the same account, so the document counts as a change.
  const same =
    verified !== null && verified.fingerprint === undefined && sameWire(verified, state.requested);
  // A new ask that is not the verified one is a change. Reading the same ask again (a person
  // settled a field), or the verified instructions themselves, is not.
  // A document's ask replacing typed instructions is a new ask even when the last four match.
  const sameAsBefore = previous?.fingerprint === undefined && sameWire(previous, state.requested);
  if (!same && !sameAsBefore) state.changedAt = ctx.deps.now();
  if (verified !== null && !same) {
    const wasPending = state.changePending;
    state.changePending = true;
    if (!wasPending) {
      raiseItem(ctx, {
        id: `queue:instructions-changed:${reading.documentId}`,
        fileId: reading.fileId,
        reason:
          "Wire instructions differ from the verified ones. Payment is held until a person calls the number on file.",
        severity: "high",
        owner: "closer",
        source: { type: "conflict", id: `instructions:${reading.documentId}` },
      });
    }
  }
}

/** Everything that follows a new or changed reading. Used again after a person resolves a field. */
export function afterReading(ctx: WorkflowContext, documentId: string): void {
  const reading = ctx.ledger.readings[documentId];
  if (reading === undefined) return;
  raiseFlags(ctx, reading);
  if (reading.aiKind === "wire-instructions") applyWireInstructions(ctx, reading);
  refreshRequirement(ctx, documentId);
  syncQueue(ctx);
}

/**
 * Reads a document three times, keeps every quote and page, and sorts the result: accepted
 * values satisfy their requirement, anything unknown or in disagreement goes to the queue, and
 * checks against the order (payoff variance, per diem, expiry) raise review items.
 */
export async function processDocument(
  ctx: WorkflowContext,
  documentId: string,
  transport: ModelTransport,
  options: ProcessOptions = {},
): Promise<Result<DocumentReading>> {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  if (doc === undefined) return refuse("Document not found");
  // A person chose the kind of an uploaded PDF; its text has no printed label to tell it apart.
  const upload = ctx.ledger.docMeta[documentId]?.upload;
  const aiKind = upload?.aiKind ?? aiKindOf(doc);
  if (aiKind === null) return refuse("This document type cannot be read by the AI");
  const result = await readDocument(toDocumentInput(doc, aiKind, upload?.scanPages), transport, {
    checkKind: options.checkKind === true,
  });
  if (result.documentTypeMismatch !== undefined) {
    // Nothing was read. The document stays on the file with a person, and nothing is invented.
    const reason =
      result.documentTypeMismatch.found === "unchecked"
        ? uncheckedMessage(result.documentTypeMismatch.failure)
        : TYPE_MISMATCH_MESSAGE;
    holdForPerson(ctx, documentId, reason);
    return refuse(reason);
  }
  const reading = toReading(ctx, doc, aiKind, result);
  ctx.ledger.readings[documentId] = reading;
  const accepted = Object.values(reading.fields).filter(
    (f) => f.value.status === "accepted",
  ).length;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "document.read",
    subject: { type: "document", id: documentId },
    before: null,
    after: `${aiKind}: ${accepted} of ${Object.keys(reading.fields).length} fields accepted by three reads`,
  });
  afterReading(ctx, documentId);
  if (aiKind === "purchase-contract") syncFileFromContract(ctx, SYSTEM_ACTOR, doc.fileId);
  return ok(reading);
}
