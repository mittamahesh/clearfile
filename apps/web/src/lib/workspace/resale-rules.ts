import { INTAKE_MAX_BYTES, intakeSizeProblem } from "../intake-limits";
import { MAX_SCAN_PAGES, MAX_UPLOAD_PAGES } from "./upload-rules";

// What the resale package upload screen and the server agree on. Plain values only, so the browser
// can import this without pulling in the PDF reader.

const MB = 1024 * 1024;

export const SPLIT_HINT =
  "Split the package: upload the resale certificate pages and the insurance certificate pages on their own.";

/** Said when a package is over the 4 MB the upload takes. It says what to do instead of failing. */
export const RESALE_TOO_BIG_MESSAGE = `This package is over ${INTAKE_MAX_BYTES / MB} MB, which is the most that can be read here, so it was not read. ${SPLIT_HINT}`;

export const RESALE_HELP = `PDF files only, up to ${INTAKE_MAX_BYTES / MB} MB and ${MAX_UPLOAD_PAGES} pages. Up to ${MAX_SCAN_PAGES} pages may be scans. A larger package is not read: split it.`;

/** Checks a choice in the browser, before anything is sent. The server checks again. */
export function checkResaleChoice(file: { size: number } | undefined): string | null {
  if (file === undefined || file.size === 0) return null;
  return intakeSizeProblem(file.size) === null ? null : RESALE_TOO_BIG_MESSAGE;
}
