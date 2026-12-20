import { notReadYetProblem } from "../intake-flow";
import { INTAKE_MAX_BYTES, INTAKE_TOO_BIG_MESSAGE } from "../intake-limits";

// What the drop zone and the server agree on. Plain values only, so the browser can import this
// without pulling in the PDF reader. The server checks everything again.

/** The most files one drop takes. Each is its own request to the server, one after another. */
export const MAX_DROP_FILES = 12;
export const TOO_MANY_FILES_MESSAGE = `Drop up to ${MAX_DROP_FILES} files at a time. Drop the rest again afterwards.`;
export const EMPTY_FILE_MESSAGE = "That file is empty. Try the original from your email.";
export const NOT_A_PDF_MESSAGE =
  "Only PDF files can be read. This file is not a PDF, so it was not read.";
/**
 * Each file travels in its own request, so the limit that matters is the one for a single file
 * (Vercel takes about 4.5 MB per request). A bigger file is turned away with what to do about it.
 */
export const DROP_TOO_BIG_MESSAGE = `${INTAKE_TOO_BIG_MESSAGE} Split it into smaller PDFs or compress it, then drop it again.`;
export const NOTHING_KEPT_MESSAGE =
  "Something went wrong with this file, and nothing was kept for it. Drop it again.";
export const WAITING_FOR_FILE_MESSAGE =
  "Waiting for a file to put it on. Type the address below, or drop the purchase contract.";

/** A plain reason when a file cannot be sent at all, otherwise null. */
export function checkDropFile(file: { name: string; size: number }): string | null {
  if (file.size <= 0) return EMPTY_FILE_MESSAGE;
  if (file.size > INTAKE_MAX_BYTES) return DROP_TOO_BIG_MESSAGE;
  const unsupported = notReadYetProblem(file.name);
  if (unsupported !== null) return unsupported;
  return /\.pdf$/i.test(file.name) ? null : NOT_A_PDF_MESSAGE;
}

const CONTRACT_NAME = /contract|purchase|agreement|\bpsa\b|\bsale\b/i;

/**
 * Contract-looking names go first, so the file is made before the rest of the stack arrives. The
 * name only sets the order; what a document is comes from reading it. Otherwise the order is kept.
 */
export function orderForDrop<T extends { name: string }>(files: readonly T[]): T[] {
  return [
    ...files.filter((file) => CONTRACT_NAME.test(file.name)),
    ...files.filter((file) => !CONTRACT_NAME.test(file.name)),
  ];
}

/** What a person chose to do with a PDF that holds several documents. */
export type BundleChoice =
  /** Read it as one document, as a PDF always was before. */
  | "whole"
  /** Read these page groups, each as its own document. */
  | number[][];

export const BAD_PARTS_MESSAGE =
  "That choice of pages does not fit this PDF, so nothing was read. Drop it again.";

/**
 * The choice a browser sent with a PDF, checked against the PDF's pages: null when none was sent,
 * "whole", or page groups. The server trusts nothing but page numbers here: every page must be in
 * the PDF and in at most one group, and there are never more groups than a person can be offered.
 */
export function parseBundleChoice(
  raw: string,
  pageCount: number,
  maxParts: number,
): BundleChoice | null | "bad" {
  if (raw === "") return null;
  if (raw === "whole") return "whole";
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return "bad";
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > maxParts) return "bad";
  const seen = new Set<number>();
  const groups: number[][] = [];
  for (const group of value) {
    if (!Array.isArray(group) || group.length === 0) return "bad";
    const pages: number[] = [];
    for (const page of group) {
      if (!Number.isInteger(page) || page < 1 || page > pageCount || seen.has(page)) return "bad";
      seen.add(page);
      pages.push(page);
    }
    groups.push(pages.sort((a, b) => a - b));
  }
  return groups;
}
