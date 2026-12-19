import type { ModelTransport } from "@clearfile/ai";
import { ok, type Result, refuse, type User } from "@clearfile/core";
import { openNewFile } from "./new-file";
import { afterReading, processDocument, TYPE_MISMATCH_MESSAGE } from "./process-document";
import type { WorkflowContext } from "./state";
import { addUploadedPdf, flagNeedsPerson, recordUnread } from "./uploads";

/** Shown when the model did not answer any of the three reads: the file waits for a person. */
export const READ_FAILED_MESSAGE =
  "The AI service did not answer, so none of the values were read. Enter them yourself below, or try again later.";
const NOT_A_CONTRACT =
  "This does not look like a purchase contract, so nothing was read. The file is open with your document attached. Enter the details yourself, or start a new file with the right document.";
const UNCHECKED =
  "We could not check that this is a purchase contract, so nothing was read. The file is open with your document attached. Enter the details yourself, or try again.";

export type ContractSource = {
  /** What the person called it: the file name, or "Pasted text". */
  fileName: string;
  /** One array of text lines per page. */
  pages: string[][];
  /** Pages (from 1) a model transcribed from a picture: nothing quoted from them is accepted. */
  scanPages?: number[];
  /** Set when a person must handle this document and no model will read it. */
  hold?: string;
};

export type NewFileRead = {
  fileId: string;
  documentId: string;
  /** read: the three reads ran. held: nothing was read. unread: the model gave no answer. */
  outcome: "read" | "held" | "unread";
  /** The plain sentence to show the person. */
  message: string;
};

/**
 * "New file" from a contract. A new file is opened at intake with no address and no dates, the
 * document is attached to it, and the contract is read three times. What the reads prove, with its
 * quote and page, becomes the file; anything else stays unknown for a person on the review screen.
 * When nothing could be read (a hold, the wrong kind of document, no answer from the model) the file
 * and the document are kept, every value is unknown, and the message says what happened. Nothing
 * is sent to anyone, and nothing is ever filled in by a guess.
 */
export async function createFileFromContract(
  ctx: WorkflowContext,
  actor: User,
  transport: ModelTransport,
  source: ContractSource,
): Promise<Result<NewFileRead>> {
  const opened = openNewFile(ctx, actor, {
    address: null,
    parties: [],
    closingDate: null,
    origin: `reading ${source.fileName}`,
  });
  if (!opened.ok) return refuse(opened.reason);
  const fileId = opened.value.fileId;
  const added = addUploadedPdf(ctx, actor, {
    fileId,
    aiKind: "purchase-contract",
    fileName: source.fileName,
    pages: source.pages,
    ...(source.scanPages === undefined ? {} : { scanPages: source.scanPages }),
    ...(source.hold === undefined ? {} : { hold: source.hold }),
  });
  if (!added.ok) return refuse(added.reason);
  const documentId = added.value.documentId;
  const kept = (outcome: "held" | "unread", message: string): Result<NewFileRead> => {
    // A held document has no reading yet: every value is unknown so the review screen can work.
    if (ctx.ledger.readings[documentId] === undefined) {
      recordUnread(ctx, documentId, "purchase-contract", message);
    }
    // The person sees one sentence, written for this screen, on the document and in the queue.
    flagNeedsPerson(ctx, documentId, message);
    afterReading(ctx, documentId);
    return ok({ fileId, documentId, outcome, message });
  };
  if (source.hold !== undefined) return kept("held", source.hold);

  const read = await processDocument(ctx, documentId, transport, { checkKind: true });
  if (!read.ok) {
    return kept("held", read.reason === TYPE_MISMATCH_MESSAGE ? NOT_A_CONTRACT : UNCHECKED);
  }
  if (read.value.reads.every((outcome) => !outcome.ok)) return kept("unread", READ_FAILED_MESSAGE);
  const fields = Object.values(read.value.fields);
  const accepted = fields.filter((f) => f.value.status === "accepted").length;
  const scans = (source.scanPages?.length ?? 0) > 0;
  return ok({
    fileId,
    documentId,
    outcome: "read",
    message: `Read three times. ${accepted} of ${fields.length} values accepted, the rest wait for you.${scans ? " Values from scanned pages always wait for you." : ""}`,
  });
}
