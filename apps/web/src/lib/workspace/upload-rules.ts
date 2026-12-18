import type { DocumentKind } from "@clearfile/ai";

// What the upload screen and the server agree on. Plain values only, so the browser can import
// this without pulling in the PDF reader. A test keeps the limits equal to the reader's own.
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_PAGES = 60;
const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

/** The document kinds a person can say an uploaded PDF is, in the words they would use. */
export const UPLOAD_KINDS: readonly { value: DocumentKind; label: string }[] = [
  { value: "payoff-letter", label: "Payoff letter" },
  { value: "commitment", label: "Title commitment" },
  { value: "wire-instructions", label: "Wire instructions" },
  { value: "hoa-statement", label: "HOA statement" },
  { value: "tax-bill", label: "Tax bill" },
  { value: "recording-fees", label: "Recording fees" },
  { value: "purchase-contract", label: "Purchase contract" },
  { value: "lien-search-report", label: "Lien search report" },
  { value: "municipal-search-response", label: "City or county reply (permits, code, utilities)" },
  { value: "assessor-record", label: "Assessor record" },
];

export const LIVE_OFF_MESSAGE = "Live AI is off, so this demo can only read its sample documents.";
export const PRIVACY_NOTICE =
  "In live mode the text of this file is sent to an outside AI service to be read. For scanned pages, a picture of the page is sent too.";
/** Most scanned pages (pages with no text) one upload may hold. Each is read twice by a model. */
export const MAX_SCAN_PAGES = 10;
export const UPLOAD_HELP = `PDF files only, up to ${MAX_UPLOAD_MB} MB and ${MAX_UPLOAD_PAGES} pages. Up to ${MAX_SCAN_PAGES} pages may be scans.`;

export const TOO_BIG_MESSAGE = `This file is over ${MAX_UPLOAD_MB} MB, which is the limit. It was not read.`;
/** Checks a choice in the browser, before anything is sent. The server checks again. */
export function checkFileChoice(file: { size: number } | undefined): string | null {
  if (file === undefined || file.size === 0) return null;
  return file.size > MAX_UPLOAD_BYTES ? TOO_BIG_MESSAGE : null;
}
