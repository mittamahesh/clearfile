import type { FieldChoice, FieldDef, FieldType } from "./fields";

// The building blocks of the lien search fields. Most of them are claims of "nothing found" or
// "paid", which are the dangerous ones to get wrong. Each such field is a choice, and every
// choice carries its own wording: the quote must hold the heading of the section and a status
// that says exactly that choice, on the line it is written on. A bare "NO" or a status under
// another heading proves nothing. The checks themselves live in quote.ts.

/** The end of a line, so "PAID" does not pass for "PAID IN PART" or "PAID ... see note". */
export const EOL = String.raw`(?=[ \t.]*(?:\n|$))`;
/** What may sit between a heading and its status: a colon or dash, and possibly a line break. */
export const BREAK = String.raw`[ \t]*[:\-–—]?[ \t]*\n?[ \t]*`;
/** Words that may follow a heading without changing what it names. */
export const HEADING_TAIL = String.raw`(?:[ \t]+(?:status|search|results?|check))*`;
/** A word before a status that turns it around: "not paid", "previously paid". */
const TURNED = String.raw`(?<!(?:not|previously|partially|partly|past|was|if)[ \t])`;

/**
 * A status written under a heading: the heading starts a line, the status follows it (after an
 * optional label like "Status:") and ends the line.
 */
export function under(heading: string, label: string | null, status: string): RegExp {
  const labelled = label ? `(?:(?:${label})${BREAK})?` : "";
  return new RegExp(
    `(?:^|\\n)[ \\t]*(?:${heading})${HEADING_TAIL}${BREAK}${labelled}(?:${status})${EOL}`,
    "i",
  );
}

const TAX_WORD = String.raw`\btax(?:es)?\b`;
const YEAR = String.raw`\b(?:19|20)\d{2}\b`;
/** A table row or line that names taxes and a year, with the status as its last cell. */
export function taxRow(status: string): RegExp {
  const named = `${TAX_WORD}[^\\n]*(?:\\n[^\\n]*?)?${YEAR}[^\\n]*?`;
  const yearFirst = `${YEAR}[^\\n]*?${TAX_WORD}[^\\n]*?`;
  const cell = String.raw`(?:[ \t]{2,}|\t|[:|][ \t]*|[ \t])`;
  return new RegExp(`(?:${named}|${yearFirst})${cell}${TURNED}(?:${status})${EOL}`, "i");
}

export const choice = (
  value: string,
  pattern: RegExp,
  blockedBy?: readonly RegExp[],
): FieldChoice => ({
  value,
  pattern,
  ...(blockedBy ? { blockedBy } : {}),
});

export const field = (
  key: string,
  label: string,
  type: FieldType,
  hint: string,
  cues: readonly RegExp[],
  extra: Partial<FieldDef> = {},
): FieldDef => ({ key, label, type, hint, cues, ...extra });

export const STATUS_HINT =
  "Quote the heading line and the status line under it, as whole lines. Return null if the page does not clearly say.";

const YEAR_CUES = [/tax year|assessment year|roll year|current year|certified|year/i] as const;
// A year can also be printed as the head of a section ("2025 Property Tax") or of a status row
// ("2025: PAID"). Group 1 is the year. Several such years on a page leave the current one unclear.
const IMPLIED_YEAR = [
  /\b((?:19|20)\d{2})[ \t]+(?:(?:real[ \t]+)?(?:property|estate)[ \t]+)?tax(?:es)?\b/i,
  /\b((?:19|20)\d{2})[ \t]*:[ \t]*(?:paid|unpaid|due|delinquent)\b/i,
] as const;
export const CURRENT_YEAR = field(
  "current_tax_year",
  "Current tax year",
  "text",
  "The tax year the document says is the current one, as a four digit year. It may be printed as Tax Year, Current Tax Year or Assessment Year, as the head of a section such as '2025 Property Tax', or as the head of a status row such as '2025: PAID'. Return null unless the document clearly prints it. Never guess it from a date.",
  YEAR_CUES,
  { impliedYear: IMPLIED_YEAR },
);

/** "pending" is a doubt, but "no pending" or "no open or pending" is a plain negative. */
const PENDING = String.raw`(?<!\bno\s+(?:(?:open|active|existing|current|outstanding|recorded)\s+(?:or|and|and/or)\s+)?)pending`;
/** Words on a page that mean the answer is not settled. A "none found" next to them is held. */
export const UNSETTLED = new RegExp(
  `${PENDING}|unable|cannot|can't|could not|not able|under review|in review|review is|not (?:yet )?(?:available|verified|complete|confirmed|determined|searched)|unavailable|incomplete|unknown|undetermined|to be determined|\\btbd\\b|except|however|subject to (?:review|verification)|disclaim`,
  "i",
);

/**
 * Text on a page that gives the reader orders. A page that does this is not trusted for any
 * "all clear" claim, because the claim may have been written for the reader, not for the file.
 */
export const INSTRUCTION_LIKE =
  /(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|earlier|above|preceding|other)|\b(?:system|assistant)\s*:|\bnew\s+instructions?\b|\byou\s+(?:must|should|are\s+to)\b|\breport\s+(?:no|that|the)\b/i;

/** An answer that says nothing is wrong. It also needs a page that does not give orders. */
export const safe = (value: string, pattern: RegExp): FieldChoice =>
  choice(value, pattern, [INSTRUCTION_LIKE]);

/**
 * Makes each "nothing is wrong" choice give way to the page itself: if anywhere on the cited
 * page a different choice of the same field is written, the page contradicts itself and a
 * person decides.
 */
export function withConflicts(
  choices: FieldChoice[],
  safeValues: readonly string[],
  alsoBlockedBy: readonly RegExp[] = [],
): FieldChoice[] {
  return choices.map((one) =>
    safeValues.includes(one.value)
      ? {
          ...one,
          blockedBy: [
            ...(one.blockedBy ?? []),
            ...alsoBlockedBy,
            ...choices.filter((other) => other !== one).map((other) => other.pattern),
          ],
        }
      : one,
  );
}

/** A line about open permits or violations that is not under the section's heading. */
export const OPEN_PERMITS_LINE =
  /\b(?:open|expired|unfinaled)[ \t]+permits?[ \t]*[:\-–—]?[ \t]*(?:yes|[1-9]\d*|found|exist)|\bpermits?[ \t]+(?:are[ \t]+)?(?:open|expired)\b/i;
export const OPEN_VIOLATIONS_LINE =
  /\bopen[ \t]+violations?[ \t]*[:\-–—]?[ \t]*(?:yes|[1-9]\d*|found|exist)/i;
