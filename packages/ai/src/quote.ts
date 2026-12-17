import { canonicalMoney, type FieldDef } from "./fields";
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

/** True if the quote appears verbatim (after normalising) on the cited page. */
export function quoteOnPage(quote: string, document: DocumentInput, page: number): boolean {
  const wanted = normaliseText(quote);
  if (!wanted) return false;
  const cited = document.pages.find((candidate) => candidate.page === page);
  if (!cited) return false;
  return normaliseText(cited.lines.join("\n")).includes(wanted);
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

/**
 * Does the quote prove the value for this field? The quote must carry a cue for the field
 * and must show the value itself. Money and dates must be the only one of their kind in
 * the quote, so a quote holding two dates proves neither.
 */
export function quoteSupports(field: FieldDef, value: string, quote: string): boolean {
  if (!field.cues.some((cue) => cue.test(quote))) return false;
  switch (field.type) {
    case "money": {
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
    case "text":
      return normaliseText(quote).includes(normaliseText(value));
  }
}
