// What a person reads for the answers a "choice" field can give. The reader's own words
// ("no-open-permits") are for code; the screen shows these. A value with no label here is shown
// in a plain form of its own words, never hidden, and a test names every answer the reader can
// give so a new one cannot be forgotten.

const LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  assessment_frequency: {
    monthly: "Monthly",
    quarterly: "Quarterly",
    "semi-annually": "Twice a year",
    annually: "Once a year",
  },
  tax_status_current_year: { paid: "Paid", unpaid: "Unpaid", delinquent: "Delinquent" },
  prior_years_taxes_owed: {
    yes: "Taxes owed for prior years",
    no: "No taxes owed for prior years",
  },
  utility_status: { paid: "Paid", unpaid: "Unpaid", outstanding: "Outstanding balance" },
  permit_status: {
    "no-open-permits": "No open permits",
    "open-or-expired-permits": "Open or expired permits",
  },
  code_enforcement_status: {
    none: "No code enforcement",
    "violation-or-lien": "Violation or lien",
  },
  special_assessment_status: { none: "No special assessments", present: "Special assessments" },
  finding: { "none-found": "Nothing found", "items-found": "Items found" },
};

/** The words for a choice answer on a given field. An unlisted answer is spaced out and capitalised. */
export function choiceLabel(fieldKey: string, value: string): string {
  const known = LABELS[fieldKey]?.[value];
  if (known !== undefined) return known;
  const spaced = value.replace(/[-_]+/g, " ").trim();
  return spaced === "" ? value : `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}
