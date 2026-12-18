import { createCanvas } from "@napi-rs/canvas";
import type * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readError } from "./errors";
import {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_PAGES,
  DEFAULT_TIMEOUT_MS,
  type OpenLimits,
  withPdf,
} from "./open-pdf";

type RenderParameters = Parameters<pdfjs.PDFPageProxy["render"]>[0];

export const DEFAULT_MAX_WIDTH_PX = 1600;
/** Pages taller than twice the width are scaled down to fit this, so a long page cannot exhaust memory. */
const HEIGHT_TO_WIDTH_LIMIT = 2;
const MIN_WIDTH_PX = 100;
const MAX_WIDTH_PX = 4000;

export type RenderOptions = {
  /** The picture is scaled to this width in pixels (and never taller than twice this). Default 1600. */
  maxWidthPx?: number;
  /** Refuse files with more pages than this. Default 60. */
  maxPages?: number;
  /** Refuse files bigger than this many bytes. Default 25 MB. */
  maxBytes?: number;
  /** Give up after this many milliseconds. Default 30 seconds. */
  timeoutMs?: number;
};

export type RenderedPage = {
  page: number;
  /** A PNG file. Never empty. */
  png: Uint8Array;
  width: number;
  height: number;
};

/**
 * Draws one page of a PDF as a PNG picture, locally, so a model can read a scan that has no text
 * layer. The same safety rules as pdfToPages apply: no scripts, no fetching, no network, size and
 * time limits. A bad file throws PdfReadError, an oversized one PdfLimitError, nothing else.
 */
export async function renderPageToPng(
  bytes: Uint8Array,
  pageNumber: number,
  options: RenderOptions = {},
): Promise<RenderedPage> {
  const maxWidth = options.maxWidthPx ?? DEFAULT_MAX_WIDTH_PX;
  if (!Number.isInteger(maxWidth) || maxWidth < MIN_WIDTH_PX || maxWidth > MAX_WIDTH_PX) {
    throw new RangeError(
      `maxWidthPx must be a whole number from ${MIN_WIDTH_PX} to ${MAX_WIDTH_PX}.`,
    );
  }
  const limits: OpenLimits = {
    maxPages: options.maxPages ?? DEFAULT_MAX_PAGES,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  };
  return withPdf(bytes, limits, async (doc) => {
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.numPages) {
      throw readError("page-not-found");
    }
    const page = await doc.getPage(pageNumber);
    const natural = page.getViewport({ scale: 1 });
    const scale = Math.min(
      maxWidth / natural.width,
      (maxWidth * HEIGHT_TO_WIDTH_LIMIT) / natural.height,
    );
    const viewport = page.getViewport({ scale });
    const width = Math.max(1, Math.floor(viewport.width));
    const height = Math.max(1, Math.floor(viewport.height));
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    // A PDF page has no background of its own. Without this the picture would be transparent.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    // The library's types name browser canvases; the canvas from @napi-rs/canvas is a drop-in.
    await page.render({ canvas, canvasContext: context, viewport } as unknown as RenderParameters)
      .promise;
    const png = new Uint8Array(canvas.toBuffer("image/png"));
    return { page: pageNumber, png, width, height };
  });
}
