import { canonicalMoney } from "./fields";
import { yearColumns } from "./quote-tables";
import type { DocumentKind, ExtractedValue } from "./types";

type Fields = Record<string, ExtractedValue>;

const hold = (value: ExtractedValue, reason: string): ExtractedValue => ({
  ...value,
  value: null,
  quote: null,
  page: null,
  status: "needs-human",
  reason,
});

/** Every distinct four digit year written in the text, not counting the year of a full date. */
export function yearsIn(text: string): string[] {
  const withoutDates = text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, " ")
    .replace(/\b[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b/g, " ");
  return [...new Set(withoutDates.match(/\b(?:19|20)\d{2}\b/g) ?? [])];
}

/**
 * Checks that need two fields of the same document. A regular assessment is only a monthly
 * amount when the document says it is charged monthly. An annual amount is never turned into a
 * monthly one: the value is held for a person, and every candidate stays visible.
 */
function checkHoa(fields: Fields): Fields {
  const dues = fields.monthly_dues;
  if (dues?.status !== "accepted") return fields;
  const frequency = fields.assessment_frequency;
  if (frequency?.status === "accepted" && frequency.value === "monthly") return fields;
  const reason =
    frequency?.status === "accepted" && frequency.value !== null
      ? `This amount is charged ${frequency.value}, not monthly. A person must decide what to use.`
      : "The document does not clearly say this amount is charged monthly. A person must confirm how often it is charged.";
  return { ...fields, monthly_dues: hold(dues, reason) };
}

const NO_YEAR =
  "The document does not clearly say which tax year is current. A person must confirm the year.";

/**
 * The tax year the document names as current, or why it cannot be trusted. A year whose quote
 * shows a different or several years is not clear either.
 */
function currentYear(fields: Fields): { year: string } | { reason: string } {
  const year = fields.current_tax_year;
  if (year?.status !== "accepted" || year.value === null) return { reason: NO_YEAR };
  const shown = yearsIn(year.quote ?? "");
  if (!/^(?:19|20)\d{2}$/.test(year.value) || shown.length !== 1 || shown[0] !== year.value) {
    return { reason: NO_YEAR };
  }
  return { year: year.value };
}

/**
 * A value of "the current year" is only trusted when the quote is about that year and no other:
 * the status row or the value-table row of the current tax year, never a prior year's. When the
 * years are the column headings of the quote, the value must be the one under the current year.
 */
function onlyCurrentYear(fields: Fields, keys: readonly string[]): Fields {
  const current = currentYear(fields);
  const out = { ...fields };
  const year = fields.current_tax_year;
  if ("reason" in current && year?.status === "accepted")
    out.current_tax_year = hold(year, NO_YEAR);
  for (const key of keys) {
    const value = fields[key];
    if (value?.status !== "accepted") continue;
    if ("reason" in current) {
      out[key] = hold(value, current.reason);
      continue;
    }
    const table = yearColumns(value.quote ?? "");
    if (table) {
      // The years are the column headings: the value must sit under the current year's.
      const cell = table.cells[table.years.indexOf(current.year)];
      if (cell !== undefined && canonicalMoney(cell) === value.value) continue;
      out[key] = hold(
        value,
        `The value is not the one under the column of the current tax year ${current.year}. A person must check the column of the current year.`,
      );
      continue;
    }
    const shown = yearsIn(value.quote ?? "");
    if (shown.length === 1 && shown[0] === current.year) continue;
    const named = shown.length === 0 ? "no year" : `the year ${shown.join(" and ")}`;
    out[key] = hold(
      value,
      `The quote shows ${named}, not the current tax year ${current.year}. A person must check the row of the current year.`,
    );
  }
  return out;
}

/** "Nothing found" next to an amount owed contradicts itself: a person decides which is true. */
function checkMunicipalResponse(fields: Fields): Fields {
  const finding = fields.finding;
  const balance = fields.balance_due;
  if (finding?.status !== "accepted" || finding.value !== "none-found") return fields;
  if (balance?.status !== "accepted" || balance.value === null || !/[1-9]/.test(balance.value)) {
    return fields;
  }
  return {
    ...fields,
    finding: hold(
      finding,
      `The reply says nothing was found but the page also shows a balance of ${balance.value}. A person must check which is right.`,
    ),
  };
}

export function applyCrossChecks(kind: DocumentKind, fields: Fields): Fields {
  switch (kind) {
    case "hoa-statement":
      return checkHoa(fields);
    case "lien-search-report":
      return onlyCurrentYear(fields, ["tax_status_current_year"]);
    case "assessor-record":
      return onlyCurrentYear(fields, ["market_value_current_year", "taxable_value_current_year"]);
    case "municipal-search-response":
      return checkMunicipalResponse(fields);
    default:
      return fields;
  }
}
