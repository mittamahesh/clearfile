import type { DocumentKind as AiKind } from "@clearfile/ai";
import { ok, type Result, refuse, type User } from "@clearfile/core";
import { toCoreKind } from "./adapters";
import { uploadDocument } from "./intake";
import { raiseItem } from "./queue-sync";
import type { WorkflowContext } from "./state";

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
};

/**
 * Puts a document with a person: it shows "Needs a person" with the plain reason, a queue item is
 * raised for the processor, and no text is kept. Nothing reads it, and nothing is ever invented.
 */
export function holdForPerson(ctx: WorkflowContext, documentId: string, reason: string): void {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  const meta = ctx.ledger.docMeta[documentId];
  if (doc === undefined || meta === undefined) return;
  ctx.store.documents.put(ctx.tenantId, { ...doc, pages: doc.pages.map(() => []) });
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
  };
  if (input.hold !== undefined) holdForPerson(ctx, documentId, input.hold);
  return ok({ documentId });
}
