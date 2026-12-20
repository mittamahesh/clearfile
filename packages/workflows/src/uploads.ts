import { type DocumentKind as AiKind, FIELDS_BY_KIND } from "@clearfile/ai";
import { ok, type Result, refuse, type User } from "@clearfile/core";
import { toCoreKind } from "./adapters";
import { uploadDocument } from "./intake";
import { raiseItem } from "./queue-sync";
import {
  type DocumentReading,
  type FieldReading,
  SYSTEM_ACTOR,
  type WorkflowContext,
} from "./state";

export const unreadableQueueId = (documentId: string): string => `queue:unreadable:${documentId}`;

export type UploadedPdf = {
  fileId: string;
  /** The kind a person chose. A PDF has no printed label we can rely on to tell it apart. */
  aiKind: AiKind;
  fileName: string;
  /** One array of text lines per page. */
  pages: string[][];
  /**
   * Pages (from 1) whose lines a model transcribed from a picture. They are read like any page,
   * but no value quoted from them is accepted without a person.
   */
  scanPages?: number[];
  /**
   * Set when a person must handle this PDF and no model will read it. It is the plain sentence the
   * person sees. No text is kept: one empty page per page of the PDF.
   */
  hold?: string;
  /** True for a document that came in with a stack dropped on a file (see drop.ts). */
  dropped?: boolean;
};

/**
 * Marks a document "Needs a person" with the plain reason, and raises a queue item for the
 * processor. The text already kept is left alone.
 */
export function flagNeedsPerson(ctx: WorkflowContext, documentId: string, reason: string): void {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  const meta = ctx.ledger.docMeta[documentId];
  if (doc === undefined || meta === undefined) return;
  meta.needsPerson = reason;
  const name = meta.upload?.fileName ?? doc.id;
  raiseItem(ctx, {
    id: unreadableQueueId(documentId),
    fileId: doc.fileId,
    reason: `${name}: ${reason}`,
    severity: "medium",
    owner: "processor",
    source: { type: "conflict", id: documentId },
  });
}

/**
 * Puts a document with a person: it shows "Needs a person" with the plain reason, a queue item is
 * raised for the processor, and no text is kept. Nothing reads it, and nothing is ever invented.
 */
export function holdForPerson(ctx: WorkflowContext, documentId: string, reason: string): void {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  if (doc === undefined || ctx.ledger.docMeta[documentId] === undefined) return;
  ctx.store.documents.put(ctx.tenantId, { ...doc, pages: doc.pages.map(() => []) });
  flagNeedsPerson(ctx, documentId, reason);
}

/**
 * A PDF's text layer can hold NUL characters, which a saved workspace (jsonb) cannot keep. They
 * carry no meaning, so they are dropped before the text is stored, in every mode.
 */
const withoutNul = (pages: string[][]): string[][] =>
  pages.map((lines) => lines.map((line) => line.replaceAll("\u0000", "")));

/**
 * Puts an uploaded PDF on a file: the same "document uploaded" step every document goes through,
 * plus the file name, the kind the person chose and which pages came from a picture. A held PDF
 * keeps no text at all and goes to a person; nothing reads it. The bytes are never passed in.
 */
export function addUploadedPdf(
  ctx: WorkflowContext,
  user: User,
  input: UploadedPdf,
): Result<{ documentId: string }> {
  const documentId = `doc-upload-${ctx.deps.newId()}`;
  const added = uploadDocument(ctx, user, input.fileId, {
    id: documentId,
    kind: toCoreKind(input.aiKind),
    pages: input.hold === undefined ? withoutNul(input.pages) : input.pages.map(() => []),
  });
  if (!added.ok) return refuse(added.reason);
  const meta = ctx.ledger.docMeta[documentId];
  if (meta === undefined) return refuse("The document was not added");
  const scanPages = input.hold === undefined ? (input.scanPages ?? []) : [];
  meta.upload = {
    fileName: input.fileName,
    aiKind: input.aiKind,
    ...(scanPages.length > 0 ? { scanPages } : {}),
    ...(input.dropped === true ? { dropped: true as const } : {}),
  };
  if (input.hold !== undefined) holdForPerson(ctx, documentId, input.hold);
  return ok({ documentId });
}

/**
 * Keeps a document that nothing could read as a reading with every value unknown, so a person can
 * settle each one on the same review screen as any other read. No value is invented: each field
 * has no quote, no page and the plain reason it is empty.
 */
export function recordUnread(
  ctx: WorkflowContext,
  documentId: string,
  aiKind: AiKind,
  reason: string,
): void {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  if (doc === undefined) return;
  const fields: Record<string, FieldReading> = {};
  for (const def of FIELDS_BY_KIND[aiKind]) {
    fields[def.key] = {
      ai: {
        field: def.key,
        value: null,
        quote: null,
        page: null,
        status: "unknown",
        candidates: [],
        reason,
      },
      value: { value: null, quote: "", page: 1, status: "unknown" },
    };
  }
  const reading: DocumentReading = {
    documentId,
    fileId: doc.fileId,
    aiKind,
    readAt: ctx.deps.now(),
    fields,
    reads: [],
  };
  ctx.ledger.readings[documentId] = reading;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "document.unread",
    subject: { type: "document", id: documentId },
    before: null,
    after: `${aiKind}: nothing was read, ${Object.keys(fields).length} fields left for a person`,
  });
}

/**
 * Puts a PDF whose kind nobody could tell on a file, as "Needs a person" with the plain reason. It
 * has no kind, no text is kept (one empty page per page of the PDF) and nothing reads it.
 */
export function addUnknownPdf(
  ctx: WorkflowContext,
  user: User,
  input: { fileId: string; fileName: string; pageCount: number; reason: string },
): Result<{ documentId: string }> {
  const documentId = `doc-upload-${ctx.deps.newId()}`;
  const added = uploadDocument(ctx, user, input.fileId, {
    id: documentId,
    kind: "other",
    pages: Array.from({ length: input.pageCount }, () => []),
  });
  if (!added.ok) return refuse(added.reason);
  const meta = ctx.ledger.docMeta[documentId];
  if (meta === undefined) return refuse("The document was not added");
  meta.upload = { fileName: input.fileName, dropped: true };
  holdForPerson(ctx, documentId, input.reason);
  return ok({ documentId });
}
