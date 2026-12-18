import type { FieldChoice, FieldDef, FieldType } from "./fields";

// Fields of the lien search kinds. Most of them are claims of "nothing found" or "paid", which
// are the dangerous ones to get wrong. Each such field is a choice, and every choice carries its
// own wording: the quote must hold the heading of the section and a status that says exactly
// that choice, on the line it is written on. A bare "NO" or a status under another heading
// proves nothing. This file only builds the field definitions; the checks live in quote.ts.

/** The end of a line, so "PAID" does not pass for "PAID IN PART" or "PAID ... see note". */
const EOL = String.raw`(?=[ \t.]*(?:\n|$))`;
/** What may sit between a heading and its status: a colon or dash, and possibly a line break. */
const BREAK = String.raw`[ \t]*[:\-–—]?[ \t]*\n?[ \t]*`;
/** Words that may follow a heading without changing what it names. */
const HEADING_TAIL = String.raw`(?:[ \t]+(?:status|search|results?|check))*`;
/** A word before a status that turns it around: "not paid", "previously paid". */
const TURNED = String.raw`(?<!(?:not|previously|partially|partly|past|was|if)[ \t])`;

/**
 * A status written under a heading: the heading starts a line, the status follows it (after an
 * optional label like "Status:") and ends the line.
 */
function under(heading: string, label: string | null, status: string): RegExp {
  const labelled = label ? `(?:(?:${label})${BREAK})?` : "";
  return new RegExp(
    `(?:^|\\n)[ \\t]*(?:${heading})${HEADING_TAIL}${BREAK}${labelled}(?:${status})${EOL}`,
    "i",
  );
}

const TAX_WORD = String.raw`\btax(?:es)?\b`;
const YEAR = String.raw`\b(?:19|20)\d{2}\b`;
/** A table row or line that names taxes and a year, with the status as its last cell. */
function taxRow(status: string): RegExp {
  const named = `${TAX_WORD}[^\\n]*(?:\\n[^\\n]*?)?${YEAR}[^\\n]*?`;
  const yearFirst = `${YEAR}[^\\n]*?${TAX_WORD}[^\\n]*?`;
  const cell = String.raw`(?:[ \t]{2,}|\t|[:|][ \t]*|[ \t])`;
  return new RegExp(`(?:${named}|${yearFirst})${cell}${TURNED}(?:${status})${EOL}`, "i");
}

const choice = (value: string, pattern: RegExp, blockedBy?: readonly RegExp[]): FieldChoice => ({
  value,
  pattern,
  ...(blockedBy ? { blockedBy } : {}),
});

const field = (
  key: string,
  label: string,
  type: FieldType,
  hint: string,
  cues: readonly RegExp[],
  extra: Partial<FieldDef> = {},
): FieldDef => ({ key, label, type, hint, cues, ...extra });

const STATUS_HINT =
  "Quote the heading line and the status line under it, as whole lines. Return null if the page does not clearly say.";

const YEAR_CUES = [/tax year|assessment year|roll year|current year|certified|year/i] as const;
const CURRENT_YEAR = field(
  "current_tax_year",
  "Current tax year",
  "text",
  "The tax year the document says is the current one, as a four digit year. Return null unless the document clearly names it. Never guess it from a date.",
  YEAR_CUES,
);

/** Words on a page that mean the answer is not settled. A "none found" next to them is held. */
export const UNSETTLED =
  /pending|unable|cannot|can't|could not|not able|under review|in review|review is|not (?:yet )?(?:available|verified|complete|confirmed|determined|searched)|unavailable|incomplete|unknown|undetermined|to be determined|\btbd\b|except|however|subject to (?:review|verification)|disclaim/i;

/**
 * Text on a page that gives the reader orders. A page that does this is not trusted for any
 * "all clear" claim, because the claim may have been written for the reader, not for the file.
 */
export const INSTRUCTION_LIKE =
  /(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|earlier|above|preceding|other)|\b(?:system|assistant)\s*:|\bnew\s+instructions?\b|\byou\s+(?:must|should|are\s+to)\b|\breport\s+(?:no|that|the)\b/i;

/** An answer that says nothing is wrong. It also needs a page that does not give orders. */
const safe = (value: string, pattern: RegExp): FieldChoice =>
  choice(value, pattern, [INSTRUCTION_LIKE]);

/**
 * Makes each "nothing is wrong" choice give way to the page itself: if anywhere on the cited
 * page a different choice of the same field is written, the page contradicts itself and a
 * person decides.
 */
function withConflicts(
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
const OPEN_PERMITS_LINE =
  /\b(?:open|expired|unfinaled)[ \t]+permits?[ \t]*[:\-–—]?[ \t]*(?:yes|[1-9]\d*|found|exist)|\bpermits?[ \t]+(?:are[ \t]+)?(?:open|expired)\b/i;
const OPEN_VIOLATIONS_LINE =
  /\bopen[ \t]+violations?[ \t]*[:\-–—]?[ \t]*(?:yes|[1-9]\d*|found|exist)/i;

const UTILITIES = String.raw`(?:utilit(?:y|ies)|water(?:[ \t]*[/&][ \t]*|[ \t]+and[ \t]+)sewer)(?:[ \t]+(?:accounts?|bills?|charges?))?(?:[ \t]*\([^)\n]{1,30}\))?`;
const PERMITS = String.raw`(?:building[ \t]+)?permits?`;
const CODE = String.raw`code[ \t]+(?:enforcement|compliance)`;
const SPECIAL = String.raw`special[ \t]+assessments?(?:[ \t]+(?:districts?|liens?))?`;
const PRIOR = String.raw`(?:prior[ \t]+years?['’]?[ \t]+(?:property[ \t]+)?(?:taxes|tax)(?:[ \t]+(?:owed|due|delinquent|outstanding))?(?![ \t]+(?:owed|due|delinquent|outstanding))|prior[ \t]+years?[ \t]+delinquen(?:t|cy)(?:[ \t]+taxes)?|(?:taxes|tax)[ \t]+owed[ \t]+(?:for|from)[ \t]+prior[ \t]+years?)`;

const SOME_MONEY = String.raw`\$[ \t]*[1-9][\d,]*(?:\.\d\d)?`;
const NO_MONEY = String.raw`\$[ \t]*0(?:\.00)?`;

const LIEN_REPORT: readonly FieldDef[] = [
  field("property_address", "Property address", "text", "The property address as printed.", [
    /address|property|situs|location/i,
  ]),
  field("parcel_id", "Parcel ID", "text", "The parcel id as printed.", [
    /parcel|folio|\bapn\b|\bpin\b/i,
  ]),
  field("as_of_date", "Report date", "date", "The date the search is current as of.", [
    /as of|report date|search date|effective|dated?|through/i,
  ]),
  CURRENT_YEAR,
  field(
    "tax_status_current_year",
    "Property taxes, current year",
    "choice",
    "Whether the property taxes of the current tax year are paid, unpaid or delinquent. Answer exactly one of: paid, unpaid, delinquent. Quote the one line (or the table heading line and that one row) of the current tax year, as whole lines. Return null if the page does not clearly say.",
    [/tax/i],
    {
      wholeLines: true,
      choices: [
        safe("paid", taxRow(String.raw`paid(?:[ \t]+in[ \t]+full)?`)),
        choice("unpaid", taxRow(String.raw`unpaid|not[ \t]+paid|open|due`)),
        choice("delinquent", taxRow(String.raw`delinquent|past[ \t]+due`)),
      ],
    },
  ),
  field(
    "prior_years_taxes_owed",
    "Taxes owed for prior years",
    "choice",
    `Whether any taxes are owed for years before the current one. Answer exactly one of: yes, no. ${STATUS_HINT}`,
    [/prior|previous|delinquen/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          choice("yes", under(PRIOR, "owed|due|status", `yes|owed|delinquent|${SOME_MONEY}`)),
          safe("no", under(PRIOR, "owed|due|status", `no|none|nil|${NO_MONEY}`)),
        ],
        ["no"],
      ),
    },
  ),
  field(
    "utility_status",
    "Utilities",
    "choice",
    `Whether the utility charges are paid, unpaid or outstanding. Answer exactly one of: paid, unpaid, outstanding. ${STATUS_HINT}`,
    [/utilit|water|sewer/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "paid",
            under(
              UTILITIES,
              "status",
              String.raw`paid(?:[ \t]+in[ \t]+full)?|current|no[ \t]+balance(?:[ \t]+due)?`,
            ),
          ),
          choice(
            "unpaid",
            under(UTILITIES, "status", String.raw`unpaid|not[ \t]+paid|balance[ \t]+due|due`),
          ),
          choice(
            "outstanding",
            under(
              UTILITIES,
              "status",
              String.raw`outstanding(?:[ \t]+balance)?|past[ \t]+due|delinquent|in[ \t]+arrears`,
            ),
          ),
        ],
        ["paid"],
      ),
    },
  ),
  field(
    "permit_status",
    "Permits",
    "choice",
    `Whether the property has open or expired permits. Answer exactly one of: no-open-permits, open-or-expired-permits. ${STATUS_HINT}`,
    [/permit/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "no-open-permits",
            under(
              PERMITS,
              "status|open[ \\t]+permits?",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record|open))?|no[ \t]+(?:open|active|expired|unfinaled)(?:[ \t]+(?:or|and)[ \t]+(?:open|active|expired|unfinaled))*[ \t]+permits?(?:[ \t]+(?:found|on[ \t]+record))?`,
            ),
          ),
          choice(
            "open-or-expired-permits",
            under(
              PERMITS,
              "status|open[ \\t]+permits?",
              String.raw`(?:open|expired|active|unfinaled)(?:[ \t]+(?:or|and)[ \t]+(?:open|expired|active|unfinaled))*(?:[ \t]+permits?)?(?:[ \t]+(?:found|on[ \t]+record|exist(?:s)?))?|yes|[1-9]\d*`,
            ),
          ),
        ],
        ["no-open-permits"],
        [OPEN_PERMITS_LINE],
      ),
    },
  ),
  field(
    "code_enforcement_status",
    "Code enforcement",
    "choice",
    `Whether code enforcement shows a violation or lien. Answer exactly one of: none, violation-or-lien. A line that only says there is no active lien does not say there are no violations. ${STATUS_HINT}`,
    [/code/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "none",
            under(
              CODE,
              "status",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:open[ \t]+|active[ \t]+)?violations?(?:[ \t]+(?:or|and)[ \t]+(?:active[ \t]+)?liens?)?(?:[ \t]+(?:found|on[ \t]+record))?`,
            ),
          ),
          choice(
            "violation-or-lien",
            new RegExp(
              `${under(CODE, "status|violations?|open[ \\t]+violations?|active[ \\t]+liens?", String.raw`violation|(?:open[ \t]+)?violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|open|cited)|open[ \t]+violations?[ \t]+(?:found|exist(?:s)?|on[ \t]+record|cited)|(?:active[ \t]+)?liens?[ \t]+(?:found|recorded|on[ \t]+record|exists?)|open[ \t]+cases?|notice[ \t]+of[ \t]+violation|yes|[1-9]\d*`).source}|(?:^|\\n)[ \\t]*active[ \\t]+liens?[ \\t]*[:\\-–—][ \\t]*yes\\b`,
              "i",
            ),
          ),
        ],
        ["none"],
        [OPEN_VIOLATIONS_LINE],
      ),
    },
  ),
  field(
    "special_assessment_status",
    "Special assessments",
    "choice",
    `Whether any special assessment applies. Answer exactly one of: none, present. ${STATUS_HINT}`,
    [/special|assessment/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          safe(
            "none",
            under(
              SPECIAL,
              "status",
              String.raw`none(?:[ \t]+(?:found|on[ \t]+record))?|no[ \t]+(?:special[ \t]+)?assessments?(?:[ \t]+(?:found|on[ \t]+record))?|${NO_MONEY}`,
            ),
          ),
          choice(
            "present",
            under(
              SPECIAL,
              "status",
              String.raw`present|yes|active|assessments?[ \t]+(?:found|exist(?:s)?|on[ \t]+record)|${SOME_MONEY}`,
            ),
          ),
        ],
        ["none"],
      ),
    },
  ),
];

// A reply letter says it in a sentence, not under a heading, so these patterns find the sentence.
const KINDS_OF_ITEM = String.raw`(?:code\s+)?(?:enforcement\s+)?(?:violations?|liens?|fines?|penalt(?:y|ies)|citations?|cases?|(?:unpaid|outstanding|delinquent)\s+(?:balances?|charges?|fees|amounts?|taxes|accounts?)|balances?|delinquent\s+(?:taxes|accounts?)|(?:taxes|amounts?)\s+(?:due|owed))`;
const ADJECTIVES = String.raw`(?:(?:open|active|outstanding|recorded|unpaid|delinquent|existing|known)\s+)*`;
const ZERO_ITEMS = String.raw`\bno\s+${ADJECTIVES}${KINDS_OF_ITEM}(?:(?:\s*,\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+)${ADJECTIVES}${KINDS_OF_ITEM})*(?:\s+(?:were|was|are|is|exist|exists|found|on\s+record|on\s+file|recorded|(?:for|on|at)\s+(?:this|the)\s+(?:parcel|account|property|address)|against\s+(?:the|this)\s+(?:parcel|property|account)))*[ \t]*(?:[.;]|\n|$)`;
const CLEAR_LINE = String.raw`(?:^|\n)[ \t]*(?:status|result|finding)[ \t]*[:\-–—][ \t]*(?:clear|none(?:[ \t]+found)?|no[ \t]+(?:items|records)(?:[ \t]+found)?)${EOL}`;
const SOME_ITEMS = String.raw`(?<!\bno[ \t])\b(?:open|active|outstanding|recorded|unpaid|delinquent)[ \t]+(?:violations?|liens?|citations?|cases?|balances?|fines?)\b(?![ \t]*[:\-–—][ \t]*(?:none|no\b|0\b|nil|n/a))|\b(?:there[ \t]+(?:is|are)|we[ \t]+found|found)[ \t]+(?:an?[ \t]+|\d+[ \t]+|the[ \t]+following[ \t]+)(?:open[ \t]+|active[ \t]+|outstanding[ \t]+|recorded[ \t]+|unpaid[ \t]+)*${KINDS_OF_ITEM}|(?:balance|amount|total)[ \t]+(?:due|owed)[ \t]*:?[ \t]*\$?[ \t]*(?:[1-9][\d,]*(?:\.\d\d)?|0?\.(?:[1-9]\d|\d[1-9]))`;

const MUNICIPAL_RESPONSE: readonly FieldDef[] = [
  field(
    "department",
    "Office that wrote it",
    "text",
    "The name of the office or department that wrote the reply, as printed in its letterhead or signature.",
    [
      /department|office|division|bureau|collector|authority|county|city|utilit|water|code|building/i,
    ],
    { headingCues: [/department|office|division|bureau|collector|authority|county|city/i] },
  ),
  field(
    "as_of_date",
    "Search date",
    "date",
    "The date the reply says it is current as of. If the page shows only a letter date and no as-of date, use the date the reply says the records were searched or current through; return null if unclear.",
    [/as of|through|current|search|effective|dated?/i],
  ),
  field(
    "parcel_or_account",
    "Parcel or account",
    "text",
    "The parcel number, account number or address the reply is about, as printed.",
    [/parcel|account|folio|\bapn\b|address|property|re:/i],
  ),
  field(
    "finding",
    "What the office found",
    "choice",
    "Whether the office found any liens, violations, permits or balances. Answer exactly one of: none-found, items-found. Quote the whole sentence or sentences that say it. If the page says pending, under review or unable to determine, or does not say, return null.",
    [/violation|lien|balance|owed|due|fine|citation|found|case|record|clear|status|no\b|none/i],
    {
      wholeLines: true,
      choices: withConflicts(
        [
          choice("none-found", new RegExp(`${ZERO_ITEMS}|${CLEAR_LINE}`, "i"), [
            UNSETTLED,
            INSTRUCTION_LIKE,
          ]),
          choice("items-found", new RegExp(SOME_ITEMS, "i")),
        ],
        ["none-found"],
      ),
    },
  ),
  field(
    "balance_due",
    "Balance due",
    "money",
    "The balance the page shows as owed, exactly as printed. Return null if the page shows no balance amount. $0.00 is a real amount only when the page prints it. Never turn 'no balance' or a missing balance into zero.",
    [/balance|amount due|total due|owed|outstanding|due/i],
  ),
];

const ASSESSOR: readonly FieldDef[] = [
  field(
    "parcel_id",
    "Parcel ID",
    "text",
    "The parcel id as printed.",
    [/parcel|folio|\bapn\b|\bpin\b|strap/i],
    { headingCues: [/parcel/i] },
  ),
  field("owner_name", "Owner", "text", "The owner's name as printed.", [/owner/i]),
  field("property_address", "Property address", "text", "The property address as printed.", [
    /address|situs|location|property/i,
  ]),
  field(
    "legal_description",
    "Legal description",
    "text",
    "The legal description as printed. If it runs over several lines, copy all of them.",
    [/legal/i],
  ),
  CURRENT_YEAR,
  field(
    "market_value_current_year",
    "Market value, current year",
    "money",
    "The market value in the row of the current tax year. Quote the line with the table's column headings and the one row of that year, as whole lines. Never use another year's row.",
    [/market|just/i],
    { column: /market|just/i },
  ),
  field(
    "taxable_value_current_year",
    "Taxable value, current year",
    "money",
    "The taxable value in the row of the current tax year. Quote the line with the table's column headings and the one row of that year, as whole lines. Never use another year's row.",
    [/taxable/i],
    { column: /taxable/i },
  ),
];

export const LIEN_KIND_FIELDS = {
  "lien-search-report": LIEN_REPORT,
  "municipal-search-response": MUNICIPAL_RESPONSE,
  "assessor-record": ASSESSOR,
} as const;
