import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfLimitError, readError, toTypedError } from "./errors";
import { buildLines, type PositionedText } from "./lines";

export type PdfPage = {
  page: number;
  lines: string[];
  hasTextLayer: boolean;
  /** Characters on the page, not counting whitespace. */
  characterCount: number;
};

export type PdfPages = {
  pageCount: number;
  pages: PdfPage[];
  /** True when any page has fewer than `minCharactersPerPage` characters, so a person or OCR must look. */
  needsOcr: boolean;
  warnings: string[];
};

export type PdfOptions = {
  /** Refuse files with more pages than this. Default 60. */
  maxPages?: number;
  /** Refuse files bigger than this many bytes. Default 25 MB. */
  maxBytes?: number;
  /** A page with fewer characters than this counts as having no usable text. Default 25. */
  minCharactersPerPage?: number;
  /** Give up after this many milliseconds. Default 30 seconds. */
  timeoutMs?: number;
};

export const DEFAULT_MAX_PAGES = 60;
export const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
export const DEFAULT_MIN_CHARACTERS_PER_PAGE = 25;
export const DEFAULT_TIMEOUT_MS = 30_000;

type RawItem = { str?: unknown; transform?: unknown; width?: unknown; height?: unknown };

function toPositioned(item: RawItem): PositionedText | null {
  const transform = item.transform;
  if (typeof item.str !== "string" || !Array.isArray(transform)) return null;
  const [, , , d, x, y] = transform as number[];
  return {
    str: item.str,
    x: x ?? 0,
    y: y ?? 0,
    width: typeof item.width === "number" ? item.width : 0,
    height: typeof item.height === "number" && item.height > 0 ? item.height : Math.abs(d ?? 0),
  };
}

async function readPage(
  doc: pdfjs.PDFDocumentProxy,
  pageNumber: number,
  minCharacters: number,
  warnings: string[],
): Promise<PdfPage> {
  let lines: string[] = [];
  try {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = (content.items as RawItem[])
      .map(toPositioned)
      .filter((item): item is PositionedText => item !== null);
    lines = buildLines(items);
  } catch {
    warnings.push(`Page ${pageNumber} could not be read. Treat it as unread.`);
  }
  const characterCount = lines.join("").replace(/\s/g, "").length;
  if (characterCount < minCharacters) {
    warnings.push(
      `Page ${pageNumber} has little or no text (${characterCount} characters). It may be a scan and need OCR.`,
    );
  }
  return { page: pageNumber, lines, hasTextLayer: characterCount > 0, characterCount };
}

async function readDocument(
  task: pdfjs.PDFDocumentLoadingTask,
  maxPages: number,
  minCharacters: number,
): Promise<PdfPages> {
  const doc = await task.promise;
  if (doc.numPages > maxPages) {
    throw new PdfLimitError(
      "pages",
      `The PDF has ${doc.numPages} pages, which is over the limit of ${maxPages}. It was not read.`,
    );
  }
  const warnings: string[] = [];
  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    pages.push(await readPage(doc, n, minCharacters, warnings));
  }
  const needsOcr = pages.some((page) => page.characterCount < minCharacters);
  return { pageCount: doc.numPages, pages, needsOcr, warnings };
}

/**
 * Reads the text layer of a PDF locally. No scripts run, no fonts or other files are fetched, and
 * nothing touches the network. Files over a limit are refused with PdfLimitError; files that cannot
 * be read throw PdfReadError. Nothing else is thrown.
 */
export async function pdfToPages(bytes: Uint8Array, options: PdfOptions = {}): Promise<PdfPages> {
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const minCharacters = options.minCharactersPerPage ?? DEFAULT_MIN_CHARACTERS_PER_PAGE;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (bytes.byteLength === 0) throw readError("empty");
  if (bytes.byteLength > maxBytes) {
    throw new PdfLimitError(
      "bytes",
      `The file is ${bytes.byteLength} bytes, which is over the limit of ${maxBytes}. It was not read.`,
    );
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new PdfLimitError(
            "time",
            `Reading the PDF took longer than ${timeoutMs} ms. It was stopped.`,
          ),
        ),
      timeoutMs,
    );
  });
  let task: pdfjs.PDFDocumentLoadingTask | undefined;
  try {
    task = pdfjs.getDocument({
      // A copy, so the library can never detach the caller's buffer.
      data: bytes.slice(),
      enableXfa: false,
      useSystemFonts: false,
      disableFontFace: true,
      useWorkerFetch: false,
      useWasm: false,
      disableRange: true,
      disableStream: true,
      disableAutoFetch: true,
      stopAtErrors: false,
      verbosity: 0,
    });
    return await Promise.race([readDocument(task, maxPages, minCharacters), timeout]);
  } catch (error) {
    throw toTypedError(error);
  } finally {
    clearTimeout(timer);
    void task?.destroy().catch(() => undefined);
  }
}
