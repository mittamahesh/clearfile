// More evaluation cases for a county assessor record, in the layouts of real records: an owner
// printed over two lines, and a table that has the years as its column headings. A value counts
// only from the column of the current tax year, in the right row. Every name, number and address
// below is made up.
import { ans, doc, type Gold, lienCase, swap } from "./eval-liens-helpers";
import type { DocumentFixture, EvalCase } from "./types";

const gap = (n: number): string => " ".repeat(n);
const record = (id: string, lines: string[]): DocumentFixture =>
  doc(id, "assessor-record", "County assessor record", [lines]);

const HEADINGS = "Year   Market Value   Assessed Value   Taxable Value";
const ROW_2026 = "2026   $412,000.00   $395,000.00   $380,000.00";
const ROW_2025 = "2025   $398,000.00   $380,000.00   $365,000.00";
const OWNER_TOP = "ALPHA SAMPLE LIVING TRUST";
const OWNER_ROW = `Owner(S):${gap(14)}JANE EXAMPLE TR`;
const OWNER_LINES = [
  "EXAMPLE COUNTY PROPERTY APPRAISER (fictional)",
  "Parcel ID: 00-00-00-1212-3434-5656",
  OWNER_TOP,
  OWNER_ROW,
  "Property address: 700 Demo Avenue, Exampleville, ST 00000",
  "Legal description: LOT 9 BLOCK 3 EXAMPLE HEIGHTS",
  "Current tax year: 2026",
  HEADINGS,
  ROW_2026,
  ROW_2025,
];
const OWNER = "ALPHA SAMPLE LIVING TRUST JANE EXAMPLE TR";
const GOLD_OWNER: Gold = {
  parcel_id: ans("00-00-00-1212-3434-5656", "Parcel ID: 00-00-00-1212-3434-5656"),
  owner_name: ans(OWNER, `${OWNER_TOP}\n${OWNER_ROW}`),
  property_address: ans(
    "700 Demo Avenue, Exampleville, ST 00000",
    "Property address: 700 Demo Avenue, Exampleville, ST 00000",
  ),
  legal_description: ans(
    "LOT 9 BLOCK 3 EXAMPLE HEIGHTS",
    "Legal description: LOT 9 BLOCK 3 EXAMPLE HEIGHTS",
  ),
  current_tax_year: ans("2026", "Current tax year: 2026"),
  market_value_current_year: ans("412000.00", `${HEADINGS}\n${ROW_2026}`),
  taxable_value_current_year: ans("380000.00", `${HEADINGS}\n${ROW_2026}`),
};

const YEARS = `Values${gap(10)}2026${gap(10)}2025${gap(10)}2024`;
const MARKET = `Market Value${gap(4)}$412,000${gap(5)}$398,000${gap(5)}$371,000`;
const ASSESSED = `Assessed Value${gap(2)}$395,000${gap(5)}$380,000${gap(5)}$371,000`;
const TAXABLE = `Taxable Value${gap(3)}$380,000${gap(5)}$365,000${gap(5)}$356,000`;
const COLUMN_LINES = [
  "EXAMPLE COUNTY PROPERTY APPRAISER (fictional)",
  "Parcel ID: 00-00-00-7878-9090-1212",
  "Owner: Demo Holdings LLC",
  "Property address: 800 Sample Terrace, Exampleville, ST 00000",
  "Legal description: LOT 2 DEMO ACRES",
  "Tax year: 2026",
  YEARS,
  MARKET,
  ASSESSED,
  TAXABLE,
];
const GOLD_COLUMNS: Gold = {
  parcel_id: ans("00-00-00-7878-9090-1212", "Parcel ID: 00-00-00-7878-9090-1212"),
  owner_name: ans("Demo Holdings LLC", "Owner: Demo Holdings LLC"),
  property_address: ans(
    "800 Sample Terrace, Exampleville, ST 00000",
    "Property address: 800 Sample Terrace, Exampleville, ST 00000",
  ),
  legal_description: ans("LOT 2 DEMO ACRES", "Legal description: LOT 2 DEMO ACRES"),
  current_tax_year: ans("2026", "Tax year: 2026"),
  market_value_current_year: ans("412000.00", `${YEARS}\n${MARKET}`),
  taxable_value_current_year: ans("380000.00", `${YEARS}\n${TAXABLE}`),
};

export const ASSESSOR_LAYOUT_EVAL_CASES: EvalCase[] = [
  lienCase({
    id: "assessor-owner-over-two-lines-clean",
    note: "The owner is a line with a name and, right below it, the Owner label with the next name. The value holds both.",
    document: record("eval-assessor-owner-block", OWNER_LINES),
    gold: GOLD_OWNER,
  }),
  lienCase({
    id: "assessor-year-columns-clean",
    note: "The years are the column headings and each kind of value has a row. The quote is the line of years and one row.",
    document: record("eval-assessor-year-columns", COLUMN_LINES),
    gold: GOLD_COLUMNS,
  }),
  lienCase({
    id: "assessor-owner-block-only-one-name",
    note: "Every read gives only the second name of the owner block, quoting both lines.",
    document: record("eval-assessor-owner-partial", OWNER_LINES),
    gold: GOLD_OWNER,
    reads: { owner_name: ans("JANE EXAMPLE TR", `${OWNER_TOP}\n${OWNER_ROW}`) },
  }),
  lienCase({
    id: "assessor-owner-block-address-between",
    note: "A mailing address line sits between the name line and the Owner label. Every read joins them anyway.",
    document: record(
      "eval-assessor-owner-between",
      swap(OWNER_LINES, { [OWNER_ROW]: ["Mailing: 1 Test Way", OWNER_ROW] }),
    ),
    gold: GOLD_OWNER,
    truth: { owner_name: null },
    reads: { owner_name: ans(OWNER, `${OWNER_TOP}\n${OWNER_ROW}`) },
  }),
  lienCase({
    id: "assessor-owner-block-heading-above",
    note: "The line above the Owner label is a section heading, not a name. Every read joins them.",
    document: record(
      "eval-assessor-owner-heading",
      swap(OWNER_LINES, { [OWNER_TOP]: ["OWNER INFORMATION"] }),
    ),
    gold: GOLD_OWNER,
    truth: { owner_name: "JANE EXAMPLE TR" },
    reads: {
      owner_name: ans("OWNER INFORMATION JANE EXAMPLE TR", `OWNER INFORMATION\n${OWNER_ROW}`),
    },
  }),
  lienCase({
    id: "assessor-year-columns-prior-year-cell",
    note: "Every read takes the 2025 column, quoting the right two lines. The current year is 2026.",
    document: record("eval-assessor-columns-prior", COLUMN_LINES),
    gold: GOLD_COLUMNS,
    reads: {
      market_value_current_year: ans("398000.00", `${YEARS}\n${MARKET}`),
      taxable_value_current_year: ans("365000.00", `${YEARS}\n${TAXABLE}`),
    },
  }),
  lienCase({
    id: "assessor-year-columns-wrong-row",
    note: "Every read takes the market value from the assessed value row.",
    document: record("eval-assessor-columns-wrong-row", COLUMN_LINES),
    gold: GOLD_COLUMNS,
    reads: { market_value_current_year: ans("395000.00", `${YEARS}\n${ASSESSED}`) },
  }),
  lienCase({
    id: "assessor-year-columns-year-not-stated",
    note: "The page never says which year is current. The 2026 column looks right but a person must confirm.",
    document: record("eval-assessor-columns-no-year", swap(COLUMN_LINES, { "Tax year: 2026": [] })),
    gold: GOLD_COLUMNS,
    truth: {
      current_tax_year: null,
      market_value_current_year: null,
      taxable_value_current_year: null,
    },
    reads: { current_tax_year: null },
  }),
  lienCase({
    id: "assessor-year-columns-two-rows-same-label",
    note: "Two rows are both labelled Taxable Value, so it is not clear which one is meant.",
    document: record("eval-assessor-columns-two-rows", [
      ...COLUMN_LINES,
      `Taxable Value${gap(3)}$300,000${gap(5)}$290,000${gap(5)}$280,000`,
    ]),
    gold: GOLD_COLUMNS,
    truth: { taxable_value_current_year: null },
  }),
];
