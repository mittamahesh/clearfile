import { blankPages, PdfLimitError, PdfReadError, pdfToPages } from "@clearfile/docs";
import type { DemoRuntime } from "@clearfile/workflows";
import { DAILY_LIMIT_MESSAGE, reserveAiUpload } from "../auth/spend-limit";
import {
  LIVE_OFF_MESSAGE,
  MAX_SCAN_PAGES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_PAGES,
  TOO_BIG_MESSAGE,
} from "./upload-rules";
import { readScannedPages, scannedPageNumbers, TOO_MANY_SCANS_MESSAGE } from "./upload-scan";

export const NOT_PDF_MESSAGE =
  "Only PDF files can be uploaded. This file is not a PDF, so it was not read.";
export const NO_FILE_MESSAGE = "Choose a PDF to upload.";
export const TOO_MANY_PAGES_MESSAGE = `This PDF has more than ${MAX_UPLOAD_PAGES} pages, which is over the limit. It was not read.`;
const TOO_SLOW_MESSAGE = "Reading this PDF took too long, so it was stopped. It was not read.";
export const UNEXPECTED_MESSAGE =
  "Something went wrong reading this file. Nothing was kept. Try again.";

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

export type PreparedPdf =
  | {
      ok: true;
      /** One array of text lines per page: the PDF's own text, and a model's transcript for a scan. */
      pages: string[][];
      scanPages: number[];
      /** Set when a person must handle this PDF and no model will read it. The plain reason. */
      hold?: string;
    }
  | { ok: false; message: string };

/**
 * Every check a PDF passes before a model sees it: it has bytes, is within the size limit, starts
 * like a PDF, live AI is on, it parses within the page and time limits, and any scanned pages are
 * transcribed. A refusal creates nothing. From the first model call on, the attempt is counted
 * against the daily limits. Nothing here throws, and the bytes are never kept.
 */
export async function preparePdf(
  rt: DemoRuntime,
  input: { bytes: Uint8Array; person?: string | null | undefined },
): Promise<PreparedPdf> {
  if (input.bytes.byteLength === 0) return { ok: false, message: NO_FILE_MESSAGE };
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) return { ok: false, message: TOO_BIG_MESSAGE };
  if (!looksLikePdf(input.bytes)) return { ok: false, message: NOT_PDF_MESSAGE };
  if (rt.mode !== "live") return { ok: false, message: LIVE_OFF_MESSAGE };

  let extracted: Awaited<ReturnType<typeof pdfToPages>>;
  try {
    extracted = await pdfToPages(input.bytes, {
      maxBytes: MAX_UPLOAD_BYTES,
      maxPages: MAX_UPLOAD_PAGES,
    });
  } catch (error) {
    return { ok: false, message: readFailure(error) };
  }
  // A page with no text is a scan or an empty page, and only a picture says which. An empty page has
  // nothing to read: it is kept as an empty page and no model is asked about it.
  const lowText = scannedPageNumbers(extracted);
  let empty: number[];
  try {
    empty = await blankPages(input.bytes, lowText, {
      maxBytes: MAX_UPLOAD_BYTES,
      maxPages: MAX_UPLOAD_PAGES,
    });
  } catch {
    empty = [];
  }
  const scans = lowText.filter((page) => !empty.includes(page));
  const pages = extracted.pages.map((page) => (empty.includes(page.page) ? [] : [...page.lines]));
  if (scans.length > MAX_SCAN_PAGES) {
    return { ok: true, pages, scanPages: [], hold: TOO_MANY_SCANS_MESSAGE };
  }
  // From here on the model is called, so this is where an attempt is counted against the daily
  // limits. Every refusal above costs nothing and is not counted. It runs before any page is drawn.
  if (!reserveAiUpload(input.person ?? null, Date.now(), process.env)) {
    return { ok: false, message: DAILY_LIMIT_MESSAGE };
  }
  if (scans.length === 0) return { ok: true, pages, scanPages: [] };
  const read = await readScannedPages(input.bytes, extracted, scans, rt.transport);
  if (!read.ok) return { ok: true, pages, scanPages: [], hold: read.message };
  return { ok: true, pages: read.pages, scanPages: read.scanPages };
}
