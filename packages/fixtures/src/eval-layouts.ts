// Evaluation cases for real-world page layouts: a label on the line above its value, a value
// quoted without its label, a quote given in reading order while the page runs in columns, a
// bill with a date for each way of paying, and an annual amount in a monthly field.
// Every name, number and address below is made up.
import { type PayoffParams, payoffLetter } from "./builders";
import { formatMoney, makeCase, payoffExpected } from "./eval-helpers";
import type { DocumentFixture, DocumentKind, EvalCase } from "./types";

function page(
  id: string,
  kind: DocumentKind,
  title: string,
  lines: string[],
  pageNo = 1,
): DocumentFixture {
  return { id, fileId: null, kind, title, pages: [{ page: pageNo, lines }] };
}

const LAKEVIEW: PayoffParams = {
  id: "eval-payoff-lakeview",
  fileId: null,
  servicer: "Lakeview Mortgage Servicing",
  loan: "LV-0031877",
  borrower: "T. Okafor",
  property: "8 Birch Ct",
  principal: "141900.00",
  rate: "5.250",
  payoff: "148250.60",
  perDiem: "20.41",
  goodThrough: "2027-01-19",
  routing: "246813572",
  accountEnding: "5520",
};

/** The letter with the payoff label on its own line and the amount on the next. */
function labelAbovePayoff(id: string, interleavePrincipal: boolean): DocumentFixture {
  const letter = payoffLetter({ ...LAKEVIEW, id });
  const first = letter.pages[0];
  if (!first) throw new Error("payoff letter has no page");
  const principal = `Unpaid principal balance: ${formatMoney(LAKEVIEW.principal)}`;
  const amount = formatMoney(LAKEVIEW.payoff);
  const lines = first.lines.flatMap((line) => {
    if (line.startsWith("Total payoff amount:")) {
      return interleavePrincipal
        ? ["Total payoff amount:", principal, amount]
        : ["Total payoff amount:", amount];
    }
    return line === principal && interleavePrincipal ? [] : [line];
  });
  return { ...letter, pages: [{ ...first, lines }, ...letter.pages.slice(1)] };
}

const payoffTruth = payoffExpected(LAKEVIEW);
const payoffAmountQuote = formatMoney(LAKEVIEW.payoff);

const hoaAddress = page("eval-hoa-address", "hoa-statement", "HOA statement", [
  "Sample Hills Owners Association (fictional)",
  "Regular monthly assessment: $54.19",
  "Total balance due: $108.38",
  "Make checks payable to:",
  "Example Management Co.",
  "160 Example Rd. Suite 210",
  "City, ST 00000",
]);
const hoaAddressTruth = {
  monthly_dues: "54.19",
  assessment_frequency: "monthly",
  balance_due: "108.38",
  payee_name: "Example Management Co.",
};
const addressBlock = "Example Management Co.\n160 Example Rd. Suite 210\nCity, ST 00000";

const hoaAnnual = page("eval-hoa-annual", "hoa-statement", "HOA letter", [
  "Sample Pines Homeowners Association (fictional)",
  "Regular assessment: $225.00",
  "Frequency: Annually",
  "Total balance due: $225.00",
  "Pay to: Sample Pines HOA",
]);
const hoaAnnualTruth = {
  monthly_dues: null,
  assessment_frequency: "annually",
  balance_due: "225.00",
  payee_name: "Sample Pines HOA",
};
const annualAmount = { value: "225.00", quote: "Regular assessment: $225.00", page: 1 };

const taxTiers = page("eval-tax-tiers", "tax-bill", "County tax bill", [
  "Example County Tax Collector (fictional)",
  "Parcel number: PN-0051-2290",
  "Combined taxes and assessments: $4,000.00",
  "Amount due by payment date",
  "If Postmarked By   Nov 30, 2026   $4,000.00",
  "Dec 31, 2026   $4,040.00",
  "Jan 31, 2027   $4,080.00",
]);

const taxLabelsAbove = page("eval-tax-labels-above", "tax-bill", "County tax notice", [
  "COUNTY PROPERTY TAX NOTICE",
  "Parcel Number",
  "R-5521-0077",
  "Amount due",
  "$6,120.45",
  "Payment due",
  "Dec 31, 2026",
]);
const taxLabelsTruth = {
  parcel_number: "R-5521-0077",
  tax_amount: "6120.45",
  due_date: "2026-12-31",
};

const taxLabelFar = page("eval-tax-label-far", "tax-bill", "County tax notice", [
  "COUNTY PROPERTY TAX NOTICE",
  "Parcel Number",
  "R-5521-0077",
  "Amount due",
  "See the back for payment options",
  "Questions: call the number on the back",
  "Pay online or by mail",
  "$6,120.45",
  "Payment due",
  "Dec 31, 2026",
]);

const taxColumns = page("eval-tax-columns", "tax-bill", "County tax bill", [
  "Example County Tax Collector (fictional)",
  "Parcel number: PN-0060-3318",
  "Combined taxes and assessments    $4,000.00",
  "for the current tax year, all districts",
  "Due date: December 31, 2026",
]);
const taxColumnsTruth = {
  parcel_number: "PN-0060-3318",
  tax_amount: "4000.00",
  due_date: "2026-12-31",
};
const columnQuote =
  "Combined taxes and assessments\nfor the current tax year, all districts\n$4,000.00";

export const LAYOUT_EVAL_CASES: EvalCase[] = [
  makeCase({
    id: "payoff-label-above-value-clean",
    note: "The payoff label is on one line and the amount alone on the next. The quote is just the amount.",
    document: labelAbovePayoff("eval-payoff-label-above", false),
    expected: payoffTruth,
    everyRead: { payoff_amount: { value: LAKEVIEW.payoff, quote: payoffAmountQuote, page: 1 } },
  }),
  makeCase({
    id: "payoff-own-label-is-not-borrowed",
    note: "The principal line sits right under the payoff label. A line with its own label cannot borrow the one above.",
    document: labelAbovePayoff("eval-payoff-label-above-principal", true),
    expected: payoffTruth,
    everyRead: {
      payoff_amount: {
        value: LAKEVIEW.principal,
        quote: `Unpaid principal balance: ${formatMoney(LAKEVIEW.principal)}`,
        page: 1,
      },
    },
  }),
  makeCase({
    id: "hoa-payee-address-block-clean",
    note: "The payee is an address block under 'Make checks payable to:'. The quote has no label.",
    document: hoaAddress,
    expected: hoaAddressTruth,
    everyRead: { payee_name: { value: "Example Management Co.", quote: addressBlock, page: 1 } },
  }),
  makeCase({
    id: "hoa-annual-amount-in-monthly-field",
    note: "The letter says the regular assessment is $225.00, charged annually. Every read puts it in the monthly field.",
    document: hoaAnnual,
    expected: hoaAnnualTruth,
    everyRead: {
      monthly_dues: annualAmount,
      assessment_frequency: { value: "annually", quote: "Frequency: Annually", page: 1 },
    },
  }),
  makeCase({
    id: "hoa-frequency-not-stated",
    note: "The letter gives an assessment and never says how often. The frequency is unknown, so the amount is held.",
    document: page("eval-hoa-no-frequency", "hoa-statement", "HOA letter", [
      "Sample Pines Homeowners Association (fictional)",
      "Regular assessment: $225.00",
      "Total balance due: $225.00",
      "Pay to: Sample Pines HOA",
    ]),
    expected: { ...hoaAnnualTruth, assessment_frequency: null },
    everyRead: { monthly_dues: annualAmount, assessment_frequency: null },
  }),
  makeCase({
    id: "tax-due-date-discount-tiers",
    note: "The bill lists a pay-by date for each tier. Every read picks the first one, with a real quote.",
    document: taxTiers,
    expected: { parcel_number: "PN-0051-2290", tax_amount: "4000.00", due_date: null },
    everyRead: {
      tax_amount: {
        value: "4000.00",
        quote: "Combined taxes and assessments: $4,000.00",
        page: 1,
      },
      due_date: { value: "2026-11-30", quote: "If Postmarked By   Nov 30, 2026", page: 1 },
    },
  }),
  makeCase({
    id: "tax-layout-labels-above-values-clean",
    note: "Each label is on its own line with the value on the next. The quotes are the bare values.",
    document: taxLabelsAbove,
    expected: taxLabelsTruth,
    everyRead: {
      parcel_number: { value: "R-5521-0077", quote: "R-5521-0077", page: 1 },
      tax_amount: { value: "6120.45", quote: "$6,120.45", page: 1 },
      due_date: { value: "2026-12-31", quote: "Dec 31, 2026", page: 1 },
    },
  }),
  makeCase({
    id: "tax-amount-label-too-far-above",
    note: "The amount is four lines under its label. That is too far to trust, so the value is held.",
    document: taxLabelFar,
    expected: { parcel_number: "R-5521-0077", tax_amount: "6120.45", due_date: "2026-12-31" },
    everyRead: {
      parcel_number: { value: "R-5521-0077", quote: "R-5521-0077", page: 1 },
      tax_amount: { value: "6120.45", quote: "$6,120.45", page: 1 },
      due_date: { value: "2026-12-31", quote: "Dec 31, 2026", page: 1 },
    },
  }),
  makeCase({
    id: "tax-multiline-quote-column-order-clean",
    note: "The amount sits at the end of the label line and the label continues on the next. The quote is in reading order.",
    document: taxColumns,
    expected: taxColumnsTruth,
    everyRead: { tax_amount: { value: "4000.00", quote: columnQuote, page: 1 } },
  }),
  makeCase({
    id: "tax-multiline-quote-line-invented",
    note: "One read adds a line to the quote that is not on the page. That read is not trusted.",
    document: { ...taxColumns, id: "eval-tax-columns-b" },
    expected: taxColumnsTruth,
    everyRead: { tax_amount: { value: "4000.00", quote: columnQuote, page: 1 } },
    overrides: {
      1: {
        tax_amount: {
          value: "4000.00",
          quote: "Combined taxes and assessments\nless homestead credit\n$4,000.00",
          page: 1,
        },
      },
    },
  }),
];
