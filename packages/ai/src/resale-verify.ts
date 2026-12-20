import { canonicalMoney, choicesIn, FREQUENCY_CHOICES, normaliseValue } from "./fields";
import { datesIn, normaliseText, placeQuote } from "./quote";
import { readCheckbox } from "./resale-checkbox";
import type { ResaleFieldType } from "./resale-fields";
import { isScanPage, quoteOnUnsureLine, UNSURE_LINE_PROBLEM } from "./scan-rule";
import { joinDigits, looksLetterSpaced, squash } from "./spaced-text";
import type { DocumentPage } from "./types";

/** What a read said for one value: the value as written, its quote and its page. */
export type RawAnswer = { value: string | null; quote: string | null; page: number | null };

export type PagesOnly = { pages: readonly DocumentPage[] };

/** What a value is, so the checker knows what its quote must show. */
export type ValueSpec = {
  type: ResaleFieldType;
  /** At least one must match the quote. Absent means the quote only has to hold the value. */
  cues?: readonly RegExp[];
  /** For a date printed beside another date (a policy period): which of the two this one is. */
  datePlace?: "first" | "second";
};

export type CheckedAnswer = {
  value: string;
  quote: string | null;
  page: number | null;
  /** True only if the shape is valid, the quote is on the cited page and the quote proves it. */
  verified: boolean;
  problem: string | null;
  /** True when the quote is on a page a model transcribed from a picture. */
  fromScan: boolean;
  /** The page's own text for the quote when the page's letters are spaced apart, else null. */
  onPage: string | null;
};

const MONEY_TOKEN =
  /\$\s?\d[\d,]*(?:\.\d{1,2})?|\b\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?\b|\b\d+\.\d{2}\b/g;

/** Every distinct amount a quote prints with a dollar sign, commas or cents, in canonical form. */
export function moneyIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(MONEY_TOKEN)) {
    const money = canonicalMoney(match[0]);
    if (money !== null) found.add(money);
  }
  return [...found];
}

const DATE_TOKEN =
  /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b/g;

/** Every distinct date a quote prints, as ISO dates, in the order they are printed. */
export function datesInOrder(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(DATE_TOKEN)) {
    const iso = datesIn(match[0])[0];
    if (iso !== undefined && !found.includes(iso)) found.push(iso);
  }
  return found;
}

const digitsOf = (text: string): string => text.replace(/\D/g, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Shaped = { ok: true; value: string } | { ok: false; reason: string };

function shape(type: ResaleFieldType, raw: string): Shaped {
  const text = raw.replace(/\s+/g, " ").trim();
  switch (type) {
    case "money":
    case "date":
      return normaliseValue(type, text);
    case "period":
      return normaliseValue("choice", text, FREQUENCY_CHOICES);
    case "yes-no": {
      const answer = text.toLowerCase();
      return answer === "yes" || answer === "no"
        ? { ok: true, value: answer }
        : { ok: false, reason: 'not "yes" or "no"' };
    }
    case "email":
      return EMAIL.test(text)
        ? { ok: true, value: text.toLowerCase() }
        : { ok: false, reason: "not an email address" };
    case "phone":
      return digitsOf(text).length >= 10
        ? { ok: true, value: text }
        : { ok: false, reason: "not a phone number" };
    case "text":
      return { ok: true, value: text };
  }
}

function dateProven(spec: ValueSpec, value: string, quote: string): boolean {
  const dates = datesInOrder(quote);
  if (dates.length === 1) return dates[0] === value;
  // A policy period prints two dates side by side: the first is when it starts, the second when it ends.
  if (spec.datePlace === undefined || dates.length !== 2) return false;
  return dates[spec.datePlace === "first" ? 0 : 1] === value;
}

/**
 * What the quote must show, for a page that is letter-spaced: spacing in the quote or the value is
 * ignored, and digits a space split are put back together. A plain page is compared as written.
 */
function supports(spec: ValueSpec, value: string, rawQuote: string, spaced: boolean): boolean {
  const quote = spaced ? joinDigits(rawQuote) : rawQuote;
  switch (spec.type) {
    case "money": {
      const amounts = moneyIn(quote);
      return amounts.length === 1 && amounts[0] === value;
    }
    case "date":
      return dateProven(spec, value, quote);
    case "period": {
      const shown = choicesIn(FREQUENCY_CHOICES, quote);
      return shown.length === 1 && shown[0] === value;
    }
    case "yes-no":
      return readCheckbox(rawQuote, { spaced }) === value;
    case "phone":
      return digitsOf(quote).includes(digitsOf(value));
    case "email":
      return spaced ? squash(quote).includes(value) : quote.toLowerCase().includes(value);
    case "text":
      return spaced
        ? squash(quote).includes(squash(value))
        : normaliseText(quote).includes(normaliseText(value));
  }
}

/** A cue may sit in the quote as written or, on a letter-spaced page, in the quote with spacing removed. */
function cueShown(cues: readonly RegExp[], quote: string, spaced: boolean): boolean {
  return cues.some((cue) => cue.test(quote) || (spaced && cue.test(squash(quote))));
}

/** A box that is checked in the quote, when it is not, is the one case worth saying in words. */
const BOX_PROBLEM = "the checked box is not clear in the quote";

/**
 * Checks one answer of one read against the pages. The answer is only verified when its value has
 * the right shape, its quote is on the cited page (and not on a line a scan could not read), the
 * quote shows what the field asks for, and the quote proves exactly this value.
 */
export function checkAnswer(spec: ValueSpec, raw: RawAnswer, document: PagesOnly): CheckedAnswer {
  const given = (raw.value ?? "").trim();
  const shaped = shape(spec.type, given);
  const value = shaped.ok ? shaped.value : given;
  const fromScan = raw.page !== null && isScanPage(document, raw.page);
  const placed =
    raw.quote === null || raw.page === null ? null : placeQuote(raw.quote, document, raw.page);
  const citedPage = document.pages.find((candidate) => candidate.page === raw.page);
  // A page of spaced-out letters is judged on what the letters spell, whether the quote copies the
  // spacing or comes back clean.
  const spaced = citedPage !== undefined && looksLetterSpaced(citedPage.lines);
  let problem: string | null = null;
  if (!shaped.ok) problem = shaped.reason;
  else if (raw.quote === null || raw.page === null) problem = "no quote or page was given";
  else if (placed === null) problem = "the quote is not on the cited page";
  else if (quoteOnUnsureLine(raw.quote, document, raw.page)) problem = UNSURE_LINE_PROBLEM;
  else if (spec.cues !== undefined && !cueShown(spec.cues, raw.quote, spaced))
    problem = "the quote does not show what this value is for";
  else if (!supports(spec, value, raw.quote, spaced))
    problem = spec.type === "yes-no" ? BOX_PROBLEM : "the quote does not prove this value";
  return {
    value,
    quote: raw.quote,
    page: raw.page,
    verified: problem === null,
    problem,
    fromScan,
    onPage: placed?.how === "spaced" ? placed.onPage : null,
  };
}
