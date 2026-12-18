import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { PdfLimitError, readError, toTypedError } from "./errors";

export const DEFAULT_MAX_PAGES = 60;
export const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
export const DEFAULT_TIMEOUT_MS = 30_000;

export type OpenLimits = { maxPages: number; maxBytes: number; timeoutMs: number };

/**
 * Opens a PDF with the safety settings every read in this package shares: no scripts, no forms,
 * no system fonts, nothing fetched and no network. Files over a limit are refused with
 * PdfLimitError; anything else that goes wrong is a PdfReadError. The library task is always
 * destroyed, and nothing else is thrown.
 */
export async function withPdf<T>(
  bytes: Uint8Array,
  limits: OpenLimits,
  work: (doc: pdfjs.PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  if (bytes.byteLength === 0) throw readError("empty");
  if (bytes.byteLength > limits.maxBytes) {
    throw new PdfLimitError(
      "bytes",
      `The file is ${bytes.byteLength} bytes, which is over the limit of ${limits.maxBytes}. It was not read.`,
    );
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new PdfLimitError(
            "time",
            `Reading the PDF took longer than ${limits.timeoutMs} ms. It was stopped.`,
          ),
        ),
      limits.timeoutMs,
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
    const loading = task;
    const run = async (): Promise<T> => {
      const doc = await loading.promise;
      if (doc.numPages > limits.maxPages) {
        throw new PdfLimitError(
          "pages",
          `The PDF has ${doc.numPages} pages, which is over the limit of ${limits.maxPages}. It was not read.`,
        );
      }
      return work(doc);
    };
    return await Promise.race([run(), timeout]);
  } catch (error) {
    throw toTypedError(error);
  } finally {
    clearTimeout(timer);
    void task?.destroy().catch(() => undefined);
  }
}
