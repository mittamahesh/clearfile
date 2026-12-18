import {
  cellsOf,
  findPage,
  normaliseText,
  pageLines,
  type QuotePlace,
  quoteLines,
} from "./quote-lines";

// Values read from a table. Two shapes: column headings that name the value, with the row under
// them (tableCell), and years as column headings with a row for each kind of value (yearTable).

/** A money cell that is plainly an amount: with a dollar sign, or with cents. */
export const isPrintedAmount = (cell: string): boolean =>
  /^\$\s*\d[\d,]*(?:\.\d{1,2})?$|^\d[\d,]*\.\d{2}$/.test(cell.trim());

/** Spaces before the first character of the page line that has this text. */
function indentOf(place: QuotePlace, text: string): number {
  const raw = findPage(place.document, place.page)?.lines.find((line) => line.trim() === text);
  return raw === undefined ? 0 : raw.length - raw.trimStart().length;
}

const ALIGNED = 2;

/**
 * The cell of a table row under the column heading that matches `column`. The quote must be
 * exactly two page lines: the line with the column headings, then the one row, with no second
 * set of headings between them and the same number of cells in both. A row with more cells than
 * the headings is read only for the first column, and only when its first cell starts where the
 * first heading starts. Anything less returns null.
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
  if (hits.length !== 1 || another) return null;
  const first = hits[0] as number;
  const aligned =
    first === 0 &&
    cells.length > headings.length &&
    Math.abs(indentOf(place, lines[head] ?? "") - indentOf(place, lines[row] ?? "")) <= ALIGNED;
  if (cells.length !== headings.length && !aligned) return null;
  return cells[first] ?? null;
}

const YEAR = /^(?:19|20)\d{2}$/;
const AMOUNT = /^(?:\$\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*\.\d{2})$/;
const words = (line: string): string[] => line.split(/[\s|]+/).filter((word) => word !== "");

/** The years of a line that is only column headings of years, after an optional label. */
function yearsOfHeading(line: string): string[] | null {
  const tokens = words(line);
  const first = tokens.findIndex((token) => YEAR.test(token));
  if (first < 0) return null;
  const years = tokens.slice(first);
  const label = tokens.slice(0, first);
  const clean = years.every((year) => YEAR.test(year)) && new Set(years).size === years.length;
  return clean && label.every((word) => !/\d/.test(word)) ? years : null;
}

/** The label of a row of amounts ("Market Value") and its amounts, or null if it is no such row. */
function labelledAmounts(line: string): { label: string; amounts: string[] } | null {
  const tokens = words(line);
  const first = tokens.findIndex((token) => AMOUNT.test(token));
  if (first < 1) return null;
  const amounts = tokens.slice(first);
  return amounts.every((amount) => AMOUNT.test(amount))
    ? { label: tokens.slice(0, first).join(" "), amounts }
    : null;
}

export type YearColumns = { years: string[]; label: string; cells: string[] };

/**
 * A quote of exactly two lines: years as column headings, then one row of amounts with a label,
 * one amount under each year. It reads the quote's text only, so it does not matter how wide the
 * gaps were. The amount under a year is `cells[years.indexOf(year)]`.
 */
export function yearColumns(quote: string): YearColumns | null {
  const lines = quote
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const [head, row] = lines;
  if (lines.length !== 2 || head === undefined || row === undefined) return null;
  const years = yearsOfHeading(head);
  const body = labelledAmounts(row);
  if (!years || !body || body.amounts.length !== years.length) return null;
  return { years, label: body.label, cells: body.amounts };
}

/**
 * The year columns of a quote that is the heading line of years and one row of the cited page:
 * both lines whole and found once, the row below the headings, no other set of year headings
 * between them, and the row's label (matching `rowLabel`) shown by no other row of that table.
 */
export function yearTable(rowLabel: RegExp, quote: string, place: QuotePlace): YearColumns | null {
  const columns = yearColumns(quote);
  const [headText, rowText] = quoteLines(quote);
  if (!columns || headText === undefined || rowText === undefined) return null;
  if (!rowLabel.test(normaliseText(columns.label))) return null;
  const lines = pageLines(place);
  const normal = lines.map(normaliseText);
  const head = normal.indexOf(headText);
  const row = normal.indexOf(rowText);
  if (head < 0 || row <= head) return null;
  if (head !== normal.lastIndexOf(headText) || row !== normal.lastIndexOf(rowText)) return null;
  let end = lines.length;
  for (let at = head + 1; at < lines.length; at++) {
    if (yearsOfHeading(lines[at] ?? "")) {
      end = at;
      break;
    }
  }
  if (row >= end) return null;
  const sameLabel = lines
    .slice(head + 1, end)
    .filter((line) => rowLabel.test(normaliseText(labelledAmounts(line)?.label ?? "")));
  return sameLabel.length === 1 ? columns : null;
}
