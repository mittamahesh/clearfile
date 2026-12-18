import {
  CURRENT_YEAR,
  choice,
  field,
  INSTRUCTION_LIKE,
  UNSETTLED,
  withConflicts,
} from "./choice-cues";
import type { FieldDef } from "./fields";
import { CLEAR_LINE, SOME_ITEMS, ZERO_ITEMS } from "./municipal-patterns";

/** A balance column on a bill. A marker like "*" after the label does not change which column. */
const BALANCE_COLUMN = /\b(?:current[ \t]+balance|balance[ \t]+due|amount[ \t]+due)\b/i;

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
    "The date the reply says it is current as of. It may be labelled Report Date, Search Date, Date Prepared, Effective Date, As Of, Good Through or Dated. If the page shows only a letter date and no as-of date, use the date the reply says the records were searched or current through; copy a date only if it is printed, and return null if unclear.",
    [
      /as of|report date|search date|date prepared|prepared|effective|good through|through|current|search|dated?/i,
    ],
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
    "Whether the office found any liens, violations, permits or balances. Answer exactly one of: none-found, items-found. Quote the whole sentence or sentences that say it, as whole page lines (a sentence that wraps over two lines may be quoted as one line or with its line break). If the page says pending, under review or unable to determine, or does not say, return null.",
    [/violation|lien|balance|owed|due|fine|citation|found|case|record|clear|status|no\b|none/i],
    {
      wholeLines: true,
      wrapped: true,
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
    "The balance the page shows as owed, exactly as printed. On a bill with column headings such as Current Balance, Balance Due or Amount Due, quote the line of headings and the row under it; the amount may have no dollar sign. Return null if the page shows no balance amount. $0.00 is a real amount only when the page prints it. Never turn 'no balance' or a missing balance into zero.",
    [/balance|amount due|total due|owed|outstanding|due/i],
    { column: BALANCE_COLUMN, columnOptional: true },
  ),
];

const OWNER_LABEL = /^owners?(?:\(s\))?(?:[ \t]+(?:name|of[ \t]+record))?[ \t]*:/i;

/** The label of the one row, when the years are the column headings. */
const MARKET_ROW = /^(?:total\s+)?(?:just\s*\/\s*market|market|just)(?:\s+value)?$/;
const TAXABLE_ROW = /^(?:total\s+)?taxable(?:\s+value)?$/;

export const ASSESSOR: readonly FieldDef[] = [
  field(
    "parcel_id",
    "Parcel ID",
    "text",
    "The parcel id as printed.",
    [/parcel|folio|\bapn\b|\bpin\b|strap/i],
    { headingCues: [/parcel/i] },
  ),
  field(
    "owner_name",
    "Owner",
    "text",
    "The owner's name as printed. If the owner is printed over two lines, a line with only a name and, right below it, the line that starts with the Owner label, copy both names and quote both lines.",
    [/owner/i],
    { blockLabel: OWNER_LABEL },
  ),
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
    "The market value in the row of the current tax year. Quote the line with the table's column headings and the one row of that year, as whole lines. Never use another year's row. If the years are the column headings, quote the line of years and the one row of this value.",
    [/market|just/i],
    { column: /market|just/i, yearRow: MARKET_ROW },
  ),
  field(
    "taxable_value_current_year",
    "Taxable value, current year",
    "money",
    "The taxable value in the row of the current tax year. Quote the line with the table's column headings and the one row of that year, as whole lines. Never use another year's row. If the years are the column headings, quote the line of years and the one row of this value.",
    [/taxable/i],
    { column: /taxable/i, yearRow: TAXABLE_ROW },
  ),
];
