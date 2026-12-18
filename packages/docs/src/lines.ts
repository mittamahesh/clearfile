// Rebuilds text lines from the positioned text items a PDF stores.
// PDF coordinates have y going up, so the top of the page has the largest y.

export type PositionedText = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Items whose baselines differ by less than this share of their height are on one line. */
const LINE_TOLERANCE = 0.4;
/** A gap wider than this many text heights is a column break and becomes a run of spaces. */
const COLUMN_GAP = 1.5;
/** A gap wider than this many text heights is a single space between words. */
const WORD_GAP = 0.15;
/** Used when an item reports no height. */
const FALLBACK_HEIGHT = 10;

export const COLUMN_SEPARATOR = "   ";

function heightOf(item: PositionedText): number {
  return item.height > 0 ? item.height : FALLBACK_HEIGHT;
}

function groupIntoRows(items: PositionedText[]): PositionedText[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedText[][] = [];
  let anchorY = Number.NaN;
  for (const item of sorted) {
    const current = rows.at(-1);
    if (current !== undefined && anchorY - item.y <= LINE_TOLERANCE * heightOf(item)) {
      current.push(item);
    } else {
      rows.push([item]);
      anchorY = item.y;
    }
  }
  return rows;
}

function joinRow(row: PositionedText[]): string {
  const ordered = [...row].sort((a, b) => a.x - b.x);
  let text = "";
  let previous: PositionedText | undefined;
  for (const item of ordered) {
    const piece = item.str.trim();
    if (piece === "") continue;
    if (previous !== undefined) {
      const gap = item.x - (previous.x + previous.width);
      const unit = heightOf(item);
      const spaced = /\s$/.test(previous.str) || /^\s/.test(item.str);
      if (gap > COLUMN_GAP * unit) text += COLUMN_SEPARATOR;
      else if (gap > WORD_GAP * unit || spaced) text += " ";
    }
    text += piece;
    previous = item;
  }
  return text;
}

/** Groups items into lines, top to bottom, left to right. Empty lines are dropped. */
export function buildLines(items: PositionedText[]): string[] {
  return groupIntoRows(items)
    .map(joinRow)
    .filter((line) => line !== "");
}
