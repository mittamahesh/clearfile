import type { Document, DocumentKind } from "@clearfile/core";
import type { ReviewFlag, WorkflowContext } from "@clearfile/workflows";
import { plural } from "../format";
import { wallTime } from "./basics";
import type { DocumentRow } from "./types";

const KIND_NAME: Partial<Record<DocumentKind, string>> = {
  "purchase-contract": "Purchase contract",
  commitment: "Title commitment",
  "payoff-letter": "Payoff letter",
  "wire-instructions": "Wire instructions",
  "hoa-letter": "HOA letter",
  "closing-disclosure": "Closing Disclosure",
  "lender-instructions": "Lender instructions",
  "escrow-instructions": "Escrow instructions",
  "attorney-review-letter": "Attorney review letter",
  "lien-search-report": "Lien search report",
  "municipal-search-response": "City or county reply",
  "assessor-record": "Assessor record",
};

/** Kinds the assistant can read. Email notes and the placeholders seeded with a file cannot. */
const READABLE: ReadonlySet<DocumentKind> = new Set([
  "purchase-contract",
  "commitment",
  "payoff-letter",
  "wire-instructions",
  "hoa-letter",
  "lien-search-report",
  "municipal-search-response",
  "assessor-record",
  "other",
]);

export const isEmailNote = (doc: Document): boolean => doc.id.startsWith("doc-email-");

export function isReadable(doc: Document): boolean {
  return READABLE.has(doc.kind) && !isEmailNote(doc) && !doc.id.startsWith("doc-seed-");
}

export function documentName(doc: Document): string {
  const named = KIND_NAME[doc.kind];
  if (named !== undefined) return named;
  const first = (doc.pages[0]?.[0] ?? "Document").replace(/^Email:\s*/, "Email: ");
  return first.length > 60 ? `${first.slice(0, 57)}...` : first;
}

/** What a document is called on screen: an uploaded PDF keeps the name it came with. */
export function documentTitle(ctx: WorkflowContext, doc: Document): string {
  return ctx.ledger.docMeta[doc.id]?.upload?.fileName ?? documentName(doc);
}

export const flagQueueItemId = (flag: ReviewFlag): string => `queue:${flag.id}`;

/** Review flags on a document, open ones first. */
export function flagsOn(
  ctx: WorkflowContext,
  documentId: string,
): { flag: ReviewFlag; open: boolean }[] {
  return Object.values(ctx.ledger.flags)
    .filter((flag) => flag.documentId === documentId)
    .map((flag) => ({ flag, open: ctx.ledger.resolvedQueue[flagQueueItemId(flag)] === undefined }))
    .sort((a, b) => Number(b.open) - Number(a.open));
}

export function documentsOf(ctx: WorkflowContext, fileId: string): Document[] {
  return ctx.store.documents.list(ctx.tenantId).filter((doc) => doc.fileId === fileId);
}

function statusOf(ctx: WorkflowContext, doc: Document): DocumentRow["status"] {
  if (ctx.ledger.docMeta[doc.id]?.needsPerson !== undefined) {
    return { tone: "review", label: "Needs a person" };
  }
  const reading = ctx.ledger.readings[doc.id];
  if (reading !== undefined) {
    const open = flagsOn(ctx, doc.id).filter((entry) => entry.open).length;
    const unsettled = Object.values(reading.fields).filter((f) => f.value.status !== "accepted");
    if (open > 0 || unsettled.length > 0) {
      const count = open + unsettled.length;
      return { tone: "review", label: `${plural(count, "thing")} to check` };
    }
    return { tone: "clear", label: "Read, all clear" };
  }
  return isReadable(doc)
    ? { tone: "waiting", label: "Not read yet" }
    : { tone: "clear", label: "On file" };
}

export function documentRow(ctx: WorkflowContext, doc: Document): DocumentRow {
  const meta = ctx.ledger.docMeta[doc.id];
  const email = meta?.emailId == null ? undefined : ctx.ledger.inbox[meta.emailId];
  const opened = ctx.store.files.get(ctx.tenantId, doc.fileId)?.stageHistory[0]?.at ?? "";
  const needsPerson = meta?.needsPerson ?? null;
  return {
    id: doc.id,
    name: documentTitle(ctx, doc),
    from: email?.fromAddress ?? (meta === undefined ? "From the order" : "Added by staff"),
    pages: doc.pages.length,
    // Saved as a real instant: the day is the one on the viewer's clock, not UTC's.
    receivedOn: wallTime(meta?.receivedAt ?? opened).slice(0, 10),
    status: statusOf(ctx, doc),
    readable: isReadable(doc) && needsPerson === null,
    note: needsPerson,
    read: ctx.ledger.readings[doc.id] !== undefined,
  };
}
