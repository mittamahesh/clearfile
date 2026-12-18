export type Segment = { text: string; hit: boolean };

/** One printed line, split around the highlight, with keys that never depend on the render. */
export type LineView = { key: string; parts: (Segment & { key: string })[] };

export function lineViews(
  page: number,
  lines: readonly string[],
  quote: string | null,
): LineView[] {
  return lines.map((line, row) => ({
    key: `${page}.${row}`,
    parts: highlightLine(line, quote).map((part, at) => ({ ...part, key: `${page}.${row}.${at}` })),
  }));
}

const squash = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Splits one printed line around a verbatim quote. A quote inside the line highlights just that
 * part. A quote that runs across lines highlights each whole line it covers. No match, no
 * highlight: the line is returned untouched.
 */
export function highlightLine(line: string, quote: string | null): Segment[] {
  const wanted = squash(quote ?? "");
  if (wanted === "" || line.trim() === "") return [{ text: line, hit: false }];
  const at = line.toLowerCase().indexOf(wanted);
  if (at >= 0) {
    return [
      { text: line.slice(0, at), hit: false },
      { text: line.slice(at, at + wanted.length), hit: true },
      { text: line.slice(at + wanted.length), hit: false },
    ].filter((part) => part.text !== "");
  }
  const whole = squash(line);
  return whole.length > 3 && wanted.includes(whole)
    ? [{ text: line, hit: true }]
    : [{ text: line, hit: false }];
}

/** True when any line of the page carries the highlight. */
export function pageHasHit(lines: readonly string[], quote: string | null): boolean {
  return lines.some((line) => highlightLine(line, quote).some((part) => part.hit));
}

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

/** Dates written out in a printed line ("January 8, 2027"), as YYYY-MM-DD, in reading order. */
export function datesInText(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(
    /\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/g,
  )) {
    const month = MONTHS.findIndex(
      (name) => name.startsWith((match[1] ?? "").toLowerCase()) && (match[1] ?? "").length >= 3,
    );
    if (month < 0) continue;
    const iso = `${match[3]}-${String(month + 1).padStart(2, "0")}-${String(match[2]).padStart(2, "0")}`;
    if (!found.includes(iso)) found.push(iso);
  }
  for (const match of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    if (!found.includes(match[0])) found.push(match[0]);
  }
  return found;
}
