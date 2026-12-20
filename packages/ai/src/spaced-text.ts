// Some PDFs keep a text layer where letters are separated by spaces and the spacing is irregular:
// "S u b d ivis io n In fo rm a t io n". Plain comparison cannot match a clean quote to such a page.
// This file compares with every space removed, but only on a page that really looks like that, and
// never decides what a quote proves: it only answers whether the characters are on the page.

import type { DocumentInput } from "./types";

const INVISIBLE = /[­​-‍⁠﻿]/g;

/** The text with all spacing and invisible characters removed, case folded and quotes made plain. */
export function squash(text: string): string {
  return text
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, "")
    .toLowerCase();
}

const MIN_WORDS = 6;
/** At least this many one-letter words, so a few lot letters or list marks never make a page spaced. */
const MIN_SINGLES = 3;
/** A page where this share of the words is one letter is letter-spaced; plain English has about 4%. */
const SINGLE_SHARE = 0.4;
/** Or where the words are, on average, shorter than plain English can be. */
const SHORT_AVERAGE = 3.2;
/** A squashed quote shorter than this proves nothing about where it sits. */
const MIN_SQUASHED = 4;

/** True when the lines look like text with its letters pulled apart: many one-letter words. */
export function looksLetterSpaced(lines: readonly string[]): boolean {
  const words = lines
    .join(" ")
    .split(/\s+/)
    .map((token) => token.replace(/[^A-Za-z]/g, ""))
    .filter((token) => token !== "");
  if (words.length < MIN_WORDS) return false;
  const singles = words.filter((word) => word.length === 1).length;
  const average = words.reduce((total, word) => total + word.length, 0) / words.length;
  return (
    (singles >= MIN_SINGLES && singles / words.length >= SINGLE_SHARE) || average < SHORT_AVERAGE
  );
}

/**
 * The squashed text of the lines (joined by a line break, which squashing drops), with, for each of
 * its characters, the position it came from in that joined text.
 */
function squashWithMap(lines: readonly string[]): { text: string; from: number[]; joined: string } {
  const joined = lines.join("\n");
  let text = "";
  const from: number[] = [];
  let index = 0;
  for (const char of joined) {
    const squashed = squash(char);
    for (const out of squashed) {
      text += out;
      from.push(index);
    }
    index += char.length;
  }
  return { text, from, joined };
}

/**
 * The text of the page exactly as printed (letter spacing and all) that covers the quote, when the
 * quote is on the page once spacing is ignored. Null when it is not there, when the quote is too
 * short to place, or when the page is not letter-spaced: a normal page is only ever matched as
 * written.
 */
export function spacedQuoteSpan(quote: string, lines: readonly string[]): string | null {
  const wanted = squash(quote);
  if (wanted.length < MIN_SQUASHED || !looksLetterSpaced(lines)) return null;
  const { text, from, joined } = squashWithMap(lines);
  const at = text.indexOf(wanted);
  if (at < 0) return null;
  const start = from[at] as number;
  const last = from[at + wanted.length - 1] as number;
  return joined.slice(start, last + 1).replace(/\s*\n\s*/g, " ");
}

/** True if the phrase is printed on any page, ignoring spacing. For plain cues, never for values. */
export function pagesMention(
  pages: readonly Pick<DocumentInput["pages"][number], "lines">[],
  phrase: string,
): boolean {
  const wanted = squash(phrase);
  return pages.some((page) => squash(page.lines.join(" ")).includes(wanted));
}

/** Digits split by a space ("8 70.88") put back together. Only for text of a letter-spaced page. */
export function joinDigits(text: string): string {
  return text.replace(/(?<=\d)\s+(?=[\d.,])/g, "");
}
