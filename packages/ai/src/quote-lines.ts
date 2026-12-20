import type { DocumentInput } from "./types";

// Reading a quote and the cited page line by line. quote.ts decides what a quote proves; this
// file only answers where the quote sits on the page.

/** Where a quote was cited, so the lines around it can be used as context. */
export type QuotePlace = { document: DocumentInput; page: number };

/** Lower case, one space between words, plain quotes. Used for every text comparison. */
export function normaliseText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function findPage(document: Pick<DocumentInput, "pages">, page: number) {
  return document.pages.find((candidate) => candidate.page === page);
}

export function quoteLines(quote: string): string[] {
  return quote
    .split(/\r?\n/)
    .map(normaliseText)
    .filter((line) => line !== "");
}

/** The non-empty lines of the cited page, trimmed. */
export function pageLines(place: QuotePlace): string[] {
  const cited = findPage(place.document, place.page);
  return (cited?.lines ?? []).map((line) => line.trim()).filter((line) => line !== "");
}

const CELL_BREAK = /\s{2,}|\t|\s*\|\s*/;
/** The cells of a table row or a line of side by side labels: split at a wide gap, tab or bar. */
export const cellsOf = (line: string): string[] =>
  line
    .trim()
    .split(CELL_BREAK)
    .map((cell) => cell.trim())
    .filter((cell) => cell !== "");

/** How a quote may differ from whole page lines and still be exactly the text of the page. */
export type LineMode = {
  /** A sentence that wraps over page lines may be quoted as one line, or with its line breaks. */
  wrapped?: boolean;
  /** One quote line may be the last cells of a page line: "Taxes Owned Prior: NO" of a row. */
  cells?: boolean;
};

const MAX_WRAP = 6;

function wrapsOver(wanted: string[], onPage: string[]): boolean {
  const joined = wanted.join(" ");
  for (let start = 0; start < onPage.length; start++) {
    for (let end = start + 1; end <= Math.min(onPage.length, start + MAX_WRAP); end++) {
      if (onPage.slice(start, end).join(" ") === joined) return true;
    }
  }
  return false;
}

function isLastCells(wanted: string[], place: QuotePlace): boolean {
  if (wanted.length !== 1) return false;
  return pageLines(place).some((line) => {
    const cells = cellsOf(line).map(normaliseText);
    return cells.some((_, from) => cells.slice(from).join(" ") === wanted[0]);
  });
}

/** True if the quote is one or more complete, consecutive lines of the cited page. */
export function quoteIsWholeLines(quote: string, place: QuotePlace, mode: LineMode = {}): boolean {
  const wanted = quoteLines(quote);
  const onPage = pageLines(place).map(normaliseText);
  for (let start = 0; wanted.length > 0 && start + wanted.length <= onPage.length; start++) {
    if (wanted.every((line, offset) => onPage[start + offset] === line)) return true;
  }
  if (wanted.length === 0) return false;
  return (
    (mode.wrapped === true && wrapsOver(wanted, onPage)) ||
    (mode.cells === true && isLastCells(wanted, place))
  );
}
