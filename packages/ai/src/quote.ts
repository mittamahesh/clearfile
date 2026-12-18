import { canonicalMoney, choicesIn, type FieldDef } from "./fields";
import {
  cellsOf,
  findPage,
  normaliseText,
  pageLines,
  type QuotePlace,
  quoteIsWholeLines,
  quoteLines,
} from "./quote-lines";
import { coversNames, nameBlock } from "./quote-names";
import { isPrintedAmount, tableCell, yearTable } from "./quote-tables";
import type { DocumentInput } from "./types";

export { normaliseText, type QuotePlace, quoteIsWholeLines, tableCell };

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

const CONTEXT_LINES = 3;
/** Other page lines a reordered multi-line quote may have between its own lines. */
const EXTRA_LINES = 2;
const HEADING_LINES = 3;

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
  if (field.impliedYear?.some((form) => form.test(quote))) return true;
  const first = quote.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  if (!place || hasOwnLabel(first)) return false;
  if (linesBefore(quote, place).some((line) => field.cues.some((cue) => cue.test(line))))
    return true;
  const headingCues = field.headingCues ?? [];
  return headingLines(place).some((line) => headingCues.some((cue) => cue.test(line)));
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

function yearsOf(forms: readonly RegExp[], text: string): Set<string> {
  const years = new Set<string>();
  for (const form of forms) {
    for (const match of text.matchAll(new RegExp(form.source, "gi"))) {
      if (match[1]) years.add(match[1]);
    }
  }
  return years;
}

/**
 * The one year a year is printed as, in the quote and on the whole cited page, in the forms
 * that name a tax year without saying "tax year" ("2025 Property Tax", "2025: PAID"). Two years
 * in those forms, in the quote or anywhere on the page, and no year is clear: null.
 */
function onlyYear(forms: readonly RegExp[], quote: string, place: QuotePlace): string | null {
  const inQuote = yearsOf(forms, quote);
  const onPage = yearsOf(forms, pageLines(place).join("\n"));
  const [year] = inQuote;
  return inQuote.size === 1 && onPage.size === 1 && onPage.has(year as string)
    ? (year as string)
    : null;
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
  const mode = { wrapped: field.wrapped === true, cells: field.cellQuote === true };
  if (field.wholeLines && (!place || !quoteIsWholeLines(quote, place, mode))) return false;
  switch (field.type) {
    case "money": {
      if (field.column) {
        const cell = place ? tableCell(field.column, quote, place) : null;
        if (cell !== null) return isPrintedAmount(cell) && canonicalMoney(cell) === value;
        const years = field.yearRow && place ? yearTable(field.yearRow, quote, place) : null;
        if (years) return years.cells.some((cell) => canonicalMoney(cell) === value);
        // A heading line of several columns and a row that could not be read is not a quote of
        // one amount: the amount may sit under another heading.
        const heading = quote.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
        if (!field.columnOptional || (quoteLines(quote).length > 1 && cellsOf(heading).length > 1))
          return false;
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
    case "text": {
      const forms = field.impliedYear ?? [];
      if (forms.some((form) => form.test(quote)) && !field.cues.some((cue) => cue.test(quote))) {
        return place !== undefined && onlyYear(forms, quote, place) === value;
      }
      if (field.blockLabel && place) {
        const names = nameBlock(field.blockLabel, quote, place);
        if (names === false) return false;
        if (names) return coversNames(value, names);
      }
      return normaliseText(quote).includes(normaliseText(value));
    }
  }
}
