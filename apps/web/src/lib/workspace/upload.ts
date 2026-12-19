import type { User } from "@clearfile/core";
import { can } from "@clearfile/core";
import { PdfLimitError, PdfReadError, pdfToPages, toDocumentInput } from "@clearfile/docs";
import { addUploadedPdf, type DemoRuntime, processDocument } from "@clearfile/workflows";
import { DAILY_LIMIT_MESSAGE, reserveAiUpload } from "../auth/spend-limit";
import type { ActionResult } from "./commands";
import { ROLE_LABEL } from "./team";
import {
  LIVE_OFF_MESSAGE,
  MAX_SCAN_PAGES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_PAGES,
  TOO_BIG_MESSAGE,
  UPLOAD_KINDS,
} from "./upload-rules";
import { readScannedPages, scannedPageNumbers, TOO_MANY_SCANS_MESSAGE } from "./upload-scan";

const NOT_PDF_MESSAGE =
  "Only PDF files can be uploaded. This file is not a PDF, so it was not read.";
const NO_FILE_MESSAGE = "Choose a PDF to upload.";
const NO_KIND_MESSAGE = "Choose what kind of document this is.";
const TOO_MANY_PAGES_MESSAGE = `This PDF has more than ${MAX_UPLOAD_PAGES} pages, which is over the limit. It was not read.`;
const TOO_SLOW_MESSAGE = "Reading this PDF took too long, so it was stopped. It was not read.";
const UNEXPECTED_MESSAGE = "Something went wrong reading this file. Nothing was kept. Try again.";
const NO_ANSWER_MESSAGE =
  "The AI service did not answer, so none of the values were read. They wait for a person.";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/** True when the bytes start with the PDF signature. The file name is never trusted. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, index) => bytes[index] === byte);
}

/** The name a person sees: no folders, no control characters, and not endless. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const printable = [...base].map((ch) => (ch < " " || ch === "\u007f" ? " " : ch)).join("");
  const plain = printable.replace(/\s+/g, " ").trim();
  if (plain === "") return "document.pdf";
  return plain.length > 100 ? `${plain.slice(0, 97)}...` : plain;
}

function readFailure(error: unknown): string {
  if (error instanceof PdfLimitError) {
    if (error.limit === "bytes") return TOO_BIG_MESSAGE;
    return error.limit === "pages" ? TOO_MANY_PAGES_MESSAGE : TOO_SLOW_MESSAGE;
  }
  // PdfReadError messages are plain English and never carry the file's text. Anything else is
  // replaced, so a library message can never reach a person.
  return error instanceof PdfReadError ? error.message : UNEXPECTED_MESSAGE;
}

export type UploadInput = {
  fileId: string;
  /** What the person said the document is. Checked against the kinds we know. */
  kind: string;
  fileName: string;
  /** The PDF. Held for this call only: it is never stored, written to disk or logged. */
  bytes: Uint8Array;
  /** Who is signed in (their email), for the daily AI limit. Absent when nobody signs in. */
  person?: string | null;
};

const refused = (message: string): ActionResult => ({ ok: false, message });

/**
 * What a person is told when a PDF is kept but a person has to read it. The file stays on the file,
 * so nothing they uploaded is lost, and no model is asked to guess.
 */
const held = (message: string): ActionResult => ({ ok: true, message });

/**
 * A person uploads a real PDF on a file. Every limit is checked before the file is parsed and the
 * text layer is read locally. Pages with no text (scans) are drawn as pictures and transcribed by
 * the model, twice; a value from such a page always waits for a person. The model is first asked
 * what kind of document this is, and a mismatch means nothing is read. Anything that fails on the
 * way keeps the file with a person and never throws. Then the existing three-read flow runs:
 * quotes are checked against their pages, anything unproven goes to a person, and the audit trail
 * records the upload and the read. When live AI is off nothing is stored, so the demo cannot
 * invent a reading.
 */
export async function uploadPdf(
  rt: DemoRuntime,
  actor: User,
  input: UploadInput,
): Promise<ActionResult> {
  try {
    return await readUpload(rt, actor, input);
  } catch {
    // Nothing here is meant to throw. If something does, a person gets a plain sentence, never
    // an error page or a library message, and a file already stored stays stored.
    return refused(UNEXPECTED_MESSAGE);
  }
}

async function readUpload(rt: DemoRuntime, actor: User, input: UploadInput): Promise<ActionResult> {
  const { ctx } = rt;
  if (!can(actor, "document:upload", { tenantId: ctx.tenantId, fileId: input.fileId })) {
    return refused(`A ${ROLE_LABEL[actor.role].toLowerCase()} cannot upload documents.`);
  }
  if (ctx.store.files.get(ctx.tenantId, input.fileId) === undefined) {
    return refused("That file was not found.");
  }
  const kind = UPLOAD_KINDS.find((entry) => entry.value === input.kind);
  if (kind === undefined) return refused(NO_KIND_MESSAGE);
  if (input.bytes.byteLength === 0) return refused(NO_FILE_MESSAGE);
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) return refused(TOO_BIG_MESSAGE);
  if (!looksLikePdf(input.bytes)) return refused(NOT_PDF_MESSAGE);
  if (rt.mode !== "live") return refused(LIVE_OFF_MESSAGE);

  let extracted: Awaited<ReturnType<typeof pdfToPages>>;
  try {
    extracted = await pdfToPages(input.bytes, {
      maxBytes: MAX_UPLOAD_BYTES,
      maxPages: MAX_UPLOAD_PAGES,
    });
  } catch (error) {
    return refused(readFailure(error));
  }

  const scans = scannedPageNumbers(extracted);
  const base = {
    fileId: input.fileId,
    aiKind: kind.value,
    fileName: cleanFileName(input.fileName),
  };
  let pages = toDocumentInput(extracted, { id: input.fileId, kind: kind.value }).pages.map(
    (page) => [...page.lines],
  );
  let scanPages: number[] = [];
  if (scans.length > MAX_SCAN_PAGES) {
    const kept = addUploadedPdf(ctx, actor, { ...base, pages, hold: TOO_MANY_SCANS_MESSAGE });
    return kept.ok ? held(TOO_MANY_SCANS_MESSAGE) : refused(kept.reason);
  }
  // From here on the model is called, so this is where an attempt is counted against the daily
  // limits. Every refusal above (type, size, not a PDF, live off, unreadable, too many scans)
  // costs nothing and is not counted. It runs before any page is drawn.
  if (!reserveAiUpload(input.person ?? null, Date.now(), process.env)) {
    return refused(DAILY_LIMIT_MESSAGE);
  }
  if (scans.length > 0) {
    const read = await readScannedPages(input.bytes, extracted, scans, rt.transport);
    if (!read.ok) {
      const kept = addUploadedPdf(ctx, actor, { ...base, pages, hold: read.message });
      return kept.ok ? held(read.message) : refused(kept.reason);
    }
    pages = read.pages;
    scanPages = read.scanPages;
  }

  const added = addUploadedPdf(ctx, actor, { ...base, pages, scanPages });
  if (!added.ok) return refused(added.reason);
  const read = await processDocument(ctx, added.value.documentId, rt.transport, {
    checkKind: true,
  });
  if (!read.ok) return refused(read.reason);
  if (read.value.reads.every((outcome) => !outcome.ok)) return refused(NO_ANSWER_MESSAGE);
  const fields = Object.values(read.value.fields);
  const accepted = fields.filter((f) => f.value.status === "accepted").length;
  const waiting = scanPages.length > 0 ? " Values from scanned pages always wait for you." : "";
  return {
    ok: true,
    message: `Read three times. ${accepted} of ${fields.length} values accepted, the rest wait for you.${waiting}`,
  };
}
