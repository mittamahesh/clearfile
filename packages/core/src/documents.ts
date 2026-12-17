import type { Document, ExtractedValue } from "./schemas";

const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * True when the quote appears verbatim (ignoring runs of spaces) on the cited page.
 * A value whose quote is not on its page is not trusted.
 */
export function quoteIsOnPage(doc: Document, page: number, quote: string): boolean {
  const lines = doc.pages[page - 1];
  const wanted = squash(quote);
  if (lines === undefined || wanted === "") return false;
  return squash(lines.join(" ")).includes(wanted);
}

/** Downgrades an accepted value to unknown when its quote is not on its cited page. */
export function checkExtraction(doc: Document, extracted: ExtractedValue): ExtractedValue {
  if (extracted.status !== "accepted" || quoteIsOnPage(doc, extracted.page, extracted.quote)) {
    return extracted;
  }
  return { ...extracted, value: null, status: "unknown" };
}
