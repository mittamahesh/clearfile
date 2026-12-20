import { normaliseText } from "./quote";
import type { Candidate, DocumentInput } from "./types";

/** The marker transcribeScan puts at the start of a line where its two readings disagree. */
const UNSURE = "[unsure]";
/** The single character a transcription uses for a character it could not read. */
const UNREADABLE = "?";

/** The reason a value read from a scan is held for a person, however many reads agree. */
export const SCAN_REASON =
  "This value was read from a scanned page. A person must confirm it against the image.";

/** The problem on a candidate whose quote sits on a line the scan could not read with certainty. */
export const UNSURE_LINE_PROBLEM = "the quote is on a scanned line that could not be read reliably";

export function isScanPage(document: Pick<DocumentInput, "pages">, page: number | null): boolean {
  return document.pages.some((candidate) => candidate.page === page && candidate.source === "scan");
}

function marksUncertainty(text: string): boolean {
  return normaliseText(text).includes(UNSURE) || text.includes(UNREADABLE);
}

/**
 * True when the quote is, or sits inside, a line the two scan readings disagreed on. Such a line
 * is two competing versions of the text, so it can never prove a value.
 */
export function quoteOnUnsureLine(
  quote: string,
  document: Pick<DocumentInput, "pages">,
  page: number,
): boolean {
  if (normaliseText(quote).includes(UNSURE)) return true;
  const wanted = quote
    .split(/\r?\n/)
    .map(normaliseText)
    .filter((line) => line !== "");
  const cited = document.pages.find((candidate) => candidate.page === page);
  const unsure = (cited?.lines ?? []).map(normaliseText).filter((line) => line.includes(UNSURE));
  return unsure.some((line) => wanted.some((part) => line.includes(part)));
}

/**
 * True when the candidate was quoted from a page that was read from a picture, or from a line that
 * holds an unreadable character or an [UNSURE] marker. A transcription can misread a digit the same
 * way every time, so agreement between reads is not proof for such a value.
 */
export function readFromScan(candidate: Candidate, document: DocumentInput): boolean {
  return (
    isScanPage(document, candidate.page) ||
    (candidate.quote !== null && marksUncertainty(candidate.quote))
  );
}
