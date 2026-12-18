import { canonicalMoney, choicesIn, type FieldDef } from "./fields";
import type { DocumentInput } from "./types";

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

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

function findPage(document: DocumentInput, page: number) {
  return document.pages.find((candidate) => candidate.page === page);
}

function quoteLines(quote: string): string[] {
  return quote
    .split(/\r?\n/)
    .map(normaliseText)
    .filter((line) => line !== "");
}

/**
 * True if the quote is on the cited page. A quote that runs on as one piece must appear as one
 * piece. A quote of several lines may also be given in reading order while the page's column
 * layout puts the pieces on different lines: then every one of its lines must be on the page.
 * One line that is not on the page rejects the quote.
 */
export function quoteOnPage(quote: string, document: DocumentInput, page: number): boolean {
  const wanted = normaliseText(quote);
  if (!wanted) return false;
  const cited = findPage(document, page);
  if (!cited) return false;
  const pageText = normaliseText(cited.lines.join("\n"));
  if (pageText.includes(wanted)) return true;
  const lines = quoteLines(quote);
  if (lines.length < 2) return false;
  // Reordered lines must still sit close together: a label and an amount from opposite ends of
  // a page are not one quote. Allow at most two other page lines between and around them.
  const onPage = cited.lines.map(normaliseText).filter((line) => line !== "");
  const span = lines.length + EXTRA_LINES;
  for (let start = 0; start + 1 <= Math.max(1, onPage.length - span + 1); start++) {
    const window = onPage.slice(start, start + span).join("\n");
    if (lines.every((line) => window.includes(line))) return true;
  }
  return false;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Every distinct date written in the text, as ISO strings. */
export function datesIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))
    found.add(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) {
    found.add(`${m[3]}-${pad(Number(m[1]))}-${pad(Number(m[2]))}`);
  }
  const named = /\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g;
  for (const m of text.matchAll(named)) {
    const month = MONTHS.findIndex(
      (name) => name.startsWith((m[1] ?? "").toLowerCase()) && (m[1] ?? "").length >= 3,
    );
    if (month >= 0) found.add(`${m[3]}-${pad(month + 1)}-${pad(Number(m[2]))}`);
  }
  return [...found];
}

/** Every distinct amount written in the text, in canonical form. */
export function amountsIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const money = canonicalMoney(m[0]);
    if (money) found.add(money);
  }
  return [...found];
}

/** Digit runs, allowing spaces and hyphens inside a run ("1234 5678" is one run). */
export function digitRuns(text: string): string[] {
  return (text.match(/\d(?:[\d -]*\d)?/g) ?? []).map((run) => run.replace(/[\s-]/g, ""));
}

/** Where a quote was cited, so the lines around it can be used as context. */
export type QuotePlace = { document: DocumentInput; page: number };

const CONTEXT_LINES = 3;
/** Other page lines a reordered multi-line quote may have between its own lines. */
const EXTRA_LINES = 2;
const HEADING_LINES = 3;

function pageLines(place: QuotePlace): string[] {
  const cited = findPage(place.document, place.page);
  return (cited?.lines ?? []).map((line) => line.trim()).filter((line) => line !== "");
}

/** "Unpaid principal balance: $1.00" names its own field. A line before it cannot rename it. */
function hasOwnLabel(line: string): boolean {
  return /^\s*[A-Za-z][^:\d$]{1,60}:/.test(line);
}

/** The up-to-three non-empty page lines just before the quote's first line, if it is on one line only. */
function linesBefore(quote: string, place: QuotePlace): string[] {
  const first = quoteLines(quote)[0];
  if (first === undefined) return [];
  const lines = pageLines(place);
  const hits = lines.flatMap((line, index) => (normaliseText(line).includes(first) ? [index] : []));
  // A first line that is on the page twice could be either one, so it borrows nothing.
  const at = hits.length === 1 ? (hits[0] as number) : -1;
  return at < 0 ? [] : lines.slice(Math.max(0, at - CONTEXT_LINES), at);
}

function headingLines(place: QuotePlace): string[] {
  const lines = pageLines(place);
  const shouting = lines
    .slice(HEADING_LINES)
    .filter((line) => /^[^a-z]*[A-Z]{3}[^a-z]*$/.test(line));
  return [...lines.slice(0, HEADING_LINES), ...shouting];
}

function cueShown(field: FieldDef, quote: string, place: QuotePlace | undefined): boolean {
  if (field.cues.some((cue) => cue.test(quote))) return true;
  const first = quote.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  if (!place || hasOwnLabel(first)) return false;
  if (linesBefore(quote, place).some((line) => field.cues.some((cue) => cue.test(line))))
    return true;
  const headingCues = field.headingCues ?? [];
  return headingLines(place).some((line) => headingCues.some((cue) => cue.test(line)));
}

/** True if the quote is one or more complete, consecutive lines of the cited page. */
export function quoteIsWholeLines(quote: string, place: QuotePlace): boolean {
  const wanted = quoteLines(quote);
  const onPage = pageLines(place).map(normaliseText);
  for (let start = 0; wanted.length > 0 && start + wanted.length <= onPage.length; start++) {
    if (wanted.every((line, offset) => onPage[start + offset] === line)) return true;
  }
  return false;
}

const CELL_BREAK = /\s{2,}|\t|\s*\|\s*/;
const cellsOf = (line: string): string[] =>
  line
    .trim()
    .split(CELL_BREAK)
    .map((cell) => cell.trim())
    .filter((cell) => cell !== "");

/**
 * The cell of a table row under the column heading that matches `column`. The quote must be
 * exactly two page lines: the line with the column headings, then the one row, with no second
 * set of headings between them and the same number of cells in both. Anything less returns null.
 */
export function tableCell(column: RegExp, quote: string, place: QuotePlace): string | null {
  const wanted = quoteLines(quote);
  const lines = pageLines(place);
  const normal = lines.map(normaliseText);
  const [headText, rowText] = wanted;
  if (wanted.length !== 2 || headText === undefined || rowText === undefined) return null;
  const head = normal.indexOf(headText);
  const row = normal.indexOf(rowText);
  const unique = head === normal.lastIndexOf(headText) && row === normal.lastIndexOf(rowText);
  if (head < 0 || row <= head || !unique) return null;
  const headings = cellsOf(lines[head] ?? "");
  const hits = headings.flatMap((cell, index) => (column.test(cell) ? [index] : []));
  const cells = cellsOf(lines[row] ?? "");
  const another = lines
    .slice(head + 1, row)
    .some((line) => cellsOf(line).some((c) => column.test(c)));
  if (hits.length !== 1 || cells.length !== headings.length || another) return null;
  return cells[hits[0] as number] ?? null;
}

/** A line that carries a date without a label of its own, like one tier of a pay-by table. */
function isDateContinuation(line: string): boolean {
  return datesIn(line).length > 0 && !/^[^\d:]*:/.test(line);
}

/**
 * Every distinct date the quote and the cited page show next to the field's cue lines: on a cue
 * line, or on the unlabelled date lines just after one. More than one means the page does not
 * say which date applies.
 */
export function datesNearCues(field: FieldDef, quote: string, place: QuotePlace): string[] {
  const found = new Set(datesIn(quote));
  const lines = pageLines(place);
  lines.forEach((line, index) => {
    if (!field.cues.some((cue) => cue.test(line))) return;
    for (const date of datesIn(line)) found.add(date);
    for (const next of lines.slice(index + 1, index + 1 + CONTEXT_LINES)) {
      if (isDateContinuation(next)) for (const date of datesIn(next)) found.add(date);
    }
  });
  return [...found];
}

/**
 * Does the quote prove the value for this field? The quote must carry a cue for the field,
 * either in itself or, when it has no label of its own, in the lines just before it on the cited
 * page (or a heading of that page, for the few fields that allow it). The quote must also show
 * the value itself. Money and dates must be the only one of their kind in the quote, so a quote
 * holding two dates proves neither.
 */
export function quoteSupports(
  field: FieldDef,
  value: string,
  quote: string,
  place?: QuotePlace,
): boolean {
  if (!cueShown(field, quote, place)) return false;
  if (field.wholeLines && (!place || !quoteIsWholeLines(quote, place))) return false;
  switch (field.type) {
    case "money": {
      if (field.column) {
        const cell = place ? tableCell(field.column, quote, place) : null;
        return cell !== null && canonicalMoney(cell) === value;
      }
      const amounts = amountsIn(quote);
      return amounts.length === 1 && amounts[0] === value;
    }
    case "date": {
      const dates = datesIn(quote);
      return dates.length === 1 && dates[0] === value;
    }
    case "routing":
      return digitRuns(quote).includes(value);
    case "last4":
      return digitRuns(quote).some((run) => run.endsWith(value));
    case "choice": {
      const shown = choicesIn(field.choices ?? [], quote);
      if (shown.length !== 1 || shown[0] !== value) return false;
      const blockers = field.choices?.find((c) => c.value === value)?.blockedBy ?? [];
      if (blockers.length === 0) return true;
      const pageText = place ? pageLines(place).join("\n") : null;
      return pageText !== null && !blockers.some((blocker) => blocker.test(pageText));
    }
    case "text":
      return normaliseText(quote).includes(normaliseText(value));
  }
}
