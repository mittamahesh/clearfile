import {
  CURRENT_YEAR,
  choice,
  EOL,
  field,
  INSTRUCTION_LIKE,
  UNSETTLED,
  withConflicts,
} from "./choice-cues";
import type { FieldDef } from "./fields";

// A reply letter says it in a sentence, not under a heading, so these patterns find the sentence.
const KINDS_OF_ITEM = String.raw`(?:code\s+)?(?:enforcement\s+)?(?:violations?|liens?|fines?|penalt(?:y|ies)|citations?|cases?|(?:unpaid|outstanding|delinquent)\s+(?:balances?|charges?|fees|amounts?|taxes|accounts?)|balances?|delinquent\s+(?:taxes|accounts?)|(?:taxes|amounts?)\s+(?:due|owed))`;
const ADJECTIVES = String.raw`(?:(?:open|active|outstanding|recorded|unpaid|delinquent|existing|known)\s+)*`;
const ZERO_ITEMS = String.raw`\bno\s+${ADJECTIVES}${KINDS_OF_ITEM}(?:(?:\s*,\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+)${ADJECTIVES}${KINDS_OF_ITEM})*(?:\s+(?:were|was|are|is|exist|exists|found|on\s+record|on\s+file|recorded|(?:for|on|at)\s+(?:this|the)\s+(?:parcel|account|property|address)|against\s+(?:the|this)\s+(?:parcel|property|account)))*[ \t]*(?:[.;]|\n|$)`;
const CLEAR_LINE = String.raw`(?:^|\n)[ \t]*(?:status|result|finding)[ \t]*[:\-–—][ \t]*(?:clear|none(?:[ \t]+found)?|no[ \t]+(?:items|records)(?:[ \t]+found)?)${EOL}`;
const SOME_ITEMS = String.raw`(?<!\bno[ \t])\b(?:open|active|outstanding|recorded|unpaid|delinquent)[ \t]+(?:violations?|liens?|citations?|cases?|balances?|fines?)\b(?![ \t]*[:\-–—][ \t]*(?:none|no\b|0\b|nil|n/a))|\b(?:there[ \t]+(?:is|are)|we[ \t]+found|found)[ \t]+(?:an?[ \t]+|\d+[ \t]+|the[ \t]+following[ \t]+)(?:open[ \t]+|active[ \t]+|outstanding[ \t]+|recorded[ \t]+|unpaid[ \t]+)*${KINDS_OF_ITEM}|(?:balance|amount|total)[ \t]+(?:due|owed)[ \t]*:?[ \t]*\$?[ \t]*(?:[1-9][\d,]*(?:\.\d\d)?|0?\.(?:[1-9]\d|\d[1-9]))`;

export const MUNICIPAL_RESPONSE: readonly FieldDef[] = [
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

export const ASSESSOR: readonly FieldDef[] = [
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
