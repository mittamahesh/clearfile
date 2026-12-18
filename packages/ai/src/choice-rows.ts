import { BREAK, EOL, HEADING_TAIL } from "./choice-cues";

// Two more places a lien report may print a status, besides "heading, then status":
// - a row inside a longer line ("Property Taxes   2025: PAID   Taxes Owned Prior: NO"),
// - a heading that ends in a colon with the status on the next line, in a row that starts with a
//   short label of its own ("Permitting Status:" then "Permit   NO OPEN / EXPIRED PERMITS").
// As everywhere, the status must end its line and must come right after its own label.

/** The start of a label inside a line: the line start, a wide gap, a tab or a bar before it. */
const CELL_START = String.raw`(?:(?:^|\n)[ \t]*|[ \t]{2,}|\t|\|[ \t]*)`;

/**
 * A status after a label that may be one cell of a longer line. The status is read only from the
 * text after the label, up to the end of the line.
 */
export function inRow(label: string, extra: string | null, status: string): RegExp {
  const labelled = extra ? `(?:(?:${extra})${BREAK})?` : "";
  return new RegExp(`${CELL_START}(?:${label})${BREAK}${labelled}(?:${status})${EOL}`, "i");
}

/**
 * A status on its own line under a heading that ends in a colon. Either the heading is alone on
 * its line and the next line is `rowLabel`, a gap and the status, or the line is `rowLabel`, a
 * gap and the heading, and the next line is the status alone.
 */
export function underRow(heading: string, rowLabel: string, status: string): RegExp {
  const gap = String.raw`[ \t]+`;
  const colon = String.raw`${HEADING_TAIL}[ \t]*:[ \t]*\n[ \t]*`;
  const alone = `(?:${heading})${colon}(?:${rowLabel})${gap}(?:${status})${EOL}`;
  const shared = `(?:${rowLabel})${gap}(?:${heading})${colon}(?:${status})${EOL}`;
  return new RegExp(`(?:^|\\n)[ \\t]*(?:${alone}|${shared})`, "i");
}

/** One pattern that matches whatever any of the patterns matches. */
export function either(...patterns: RegExp[]): RegExp {
  return new RegExp(patterns.map((pattern) => `(?:${pattern.source})`).join("|"), "i");
}
