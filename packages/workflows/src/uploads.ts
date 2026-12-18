import type { DocumentKind as AiKind } from "@clearfile/ai";
import { ok, type Result, refuse, type User } from "@clearfile/core";
import { toCoreKind } from "./adapters";
import { uploadDocument } from "./intake";
import { raiseItem } from "./queue-sync";
import type { WorkflowContext } from "./state";

/** Why a scan is handed to a person. Shown as is, so it is plain English. */
export const SCAN_MESSAGE =
  "This PDF has pages with no readable text (a scan). It cannot be read automatically yet.";

export const unreadableQueueId = (documentId: string): string => `queue:unreadable:${documentId}`;

export type UploadedPdf = {
  fileId: string;
  /** The kind a person chose. A PDF has no printed label we can rely on to tell it apart. */
  aiKind: AiKind;
  fileName: string;
  /** One array of text lines per page. */
  pages: string[][];
  /** True when a page has no readable text. The lines are then not kept and nothing is read. */
  scan: boolean;
};

/**
 * Puts an uploaded PDF on a file: the same "document uploaded" step every document goes through,
 * plus the file name and the kind the person chose. A scan keeps no text at all (one empty page
 * per page of the PDF) and goes to a person; nothing reads it. The bytes are never passed in.
 */
export function addUploadedPdf(
  ctx: WorkflowContext,
  user: User,
  input: UploadedPdf,
): Result<{ documentId: string }> {
  const documentId = `doc-upload-${ctx.deps.newId()}`;
  const pages = input.scan ? input.pages.map(() => []) : input.pages;
  const added = uploadDocument(ctx, user, input.fileId, {
    id: documentId,
    kind: toCoreKind(input.aiKind),
    pages,
  });
  if (!added.ok) return refuse(added.reason);
  const meta = ctx.ledger.docMeta[documentId];
  if (meta === undefined) return refuse("The document was not added");
  meta.upload = { fileName: input.fileName, aiKind: input.aiKind };
  if (input.scan) {
    meta.needsPerson = SCAN_MESSAGE;
    raiseItem(ctx, {
      id: unreadableQueueId(documentId),
      fileId: input.fileId,
      reason: `${input.fileName}: ${SCAN_MESSAGE}`,
      severity: "medium",
      owner: "processor",
      source: { type: "conflict", id: documentId },
    });
  }
  return ok({ documentId });
}
