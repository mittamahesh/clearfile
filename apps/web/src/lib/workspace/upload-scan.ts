import { type DocumentPage, type ModelTransport, transcribeScan } from "@clearfile/ai";
import { DEFAULT_MIN_CHARACTERS_PER_PAGE, type PdfPages, renderPageToPng } from "@clearfile/docs";
import { MAX_SCAN_PAGES, MAX_UPLOAD_BYTES, MAX_UPLOAD_PAGES } from "./upload-rules";

export const TOO_MANY_SCANS_MESSAGE = `This PDF has more than ${MAX_SCAN_PAGES} scanned pages, which is too many to read here. A person must read it.`;
export const RENDER_FAILED_MESSAGE =
  "A scanned page could not be turned into a picture, so nothing was read. A person must read this document.";
export const TRANSCRIBE_FAILED_MESSAGE =
  "The AI service could not read a scanned page, so nothing was read. A person must read this document.";

/** The page numbers (from 1) that have no usable text layer: a scan, or a page too empty to trust. */
export function scannedPageNumbers(extracted: PdfPages): number[] {
  return extracted.pages
    .filter((page) => page.characterCount < DEFAULT_MIN_CHARACTERS_PER_PAGE)
    .map((page) => page.page);
}

export type ScanRead =
  | {
      ok: true;
      /** One list of lines per page: the PDF's own text, and a model's transcript for each scan. */
      pages: string[][];
      scanPages: number[];
    }
  | { ok: false; message: string };

/**
 * Draws each scanned page as a picture, has the model transcribe it twice, and puts the
 * transcripts in place of the pages' (missing) text. Any failure, on any page, gives up on the
 * whole document: a reading with a page missing could look complete when it is not. The pictures
 * live in memory for this call only. Nothing is thrown, stored or logged.
 */
export async function readScannedPages(
  bytes: Uint8Array,
  extracted: PdfPages,
  scans: readonly number[],
  transport: ModelTransport,
): Promise<ScanRead> {
  const pictures: { page: number; png: Uint8Array }[] = [];
  try {
    for (const page of scans) {
      const drawn = await renderPageToPng(bytes, page, {
        maxBytes: MAX_UPLOAD_BYTES,
        maxPages: MAX_UPLOAD_PAGES,
      });
      pictures.push({ page, png: drawn.png });
    }
  } catch {
    return { ok: false, message: RENDER_FAILED_MESSAGE };
  }

  let transcribed: DocumentPage[];
  try {
    const result = await transcribeScan(pictures, transport);
    if (result.failures.length > 0) return { ok: false, message: TRANSCRIBE_FAILED_MESSAGE };
    transcribed = result.pages;
  } catch {
    return { ok: false, message: TRANSCRIBE_FAILED_MESSAGE };
  }

  const lines = new Map(transcribed.map((page) => [page.page, [...page.lines]]));
  return {
    ok: true,
    pages: extracted.pages.map((page) => lines.get(page.page) ?? [...page.lines]),
    scanPages: [...scans],
  };
}
