import {
  buildInboundRequest,
  buildReadRequest,
  buildResaleRequest,
  DEFAULT_READ_VARIANTS,
  type DocumentInput,
  type FileSummary,
  RESALE_VARIANTS,
  RecordedTransport,
} from "@clearfile/ai";
import {
  buildResalePackage,
  type DocumentFixture,
  listDocuments,
  listEmailEvalCases,
  listEmails,
  type ResalePackageOptions,
  resalePackageAnswer,
} from "@clearfile/fixtures";
import { RESALE_PACKAGE_ID } from "./resale";

/**
 * Recorded model answers for the demo, so it works with no API key. They are built from the
 * synthetic fixtures: one hand-written read per document and field, copied from the printed
 * line, and the hand-written inbox answers from the evaluation set. The code under test still
 * does all the checking: a quote must be on its page, and all three reads must agree.
 */

/** The printed label each field sits behind. */
const LABELS: Record<string, string> = {
  payoff_amount: "Total payoff amount:",
  per_diem: "Per diem interest",
  good_through_date: "This payoff is good through",
  payee_name: "Pay to:",
  routing_number: "ABA routing number:",
  account_last_four: "Account ending:",
  loan_number: "Loan number:",
  commitment_number: "Commitment number:",
  effective_date: "Effective date:",
  proposed_insured: "Proposed insured:",
  policy_amount: "Amount of insurance:",
  balance_due: "Total balance due:",
  monthly_dues: "Regular monthly assessment:",
  assessment_frequency: "Regular monthly assessment:",
  tax_amount: "Total tax due:",
  due_date: "Due date:",
  parcel_number: "Parcel number:",
  fee_estimate: "Estimated recording fees:",
  fee_final: "Final recording fees:",
  purchase_price: "Purchase price:",
  closing_date: "Closing date:",
  buyer_name: "Buyer:",
  property_address: "Property address:",
  seller_name: "Seller:",
  earnest_money: "Earnest money deposit:",
  contract_date: "Contract date:",
  bank_name: "Bank:",
  beneficiary_name: "Beneficiary:",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "December 21, 2026." -> "2026-12-21", or null if the text is not exactly one date. */
function isoDate(text: string): string | null {
  const dates = [...text.matchAll(/([A-Z][a-z]+) (\d{1,2}), (\d{4})/g)];
  const only = dates.length === 1 ? dates[0] : undefined;
  const month = only ? MONTHS.indexOf(only[1] as string) + 1 : 0;
  if (!only || month === 0) return null;
  return `${only[3]}-${String(month).padStart(2, "0")}-${String(only[2]).padStart(2, "0")}`;
}

function printedValue(field: string, line: string, label: string): string | null {
  // The demo HOA statements label their assessment as monthly, which is what the line says.
  if (field === "assessment_frequency") return /monthly/i.test(line) ? "monthly" : null;
  const rest = line.slice(line.indexOf(label) + label.length);
  const text = (field === "per_diem" ? rest.slice(rest.lastIndexOf(":") + 1) : rest).trim();
  if (
    field === "good_through_date" ||
    field === "closing_date" ||
    field === "contract_date" ||
    field === "effective_date" ||
    field === "due_date"
  )
    return isoDate(text);
  if (/amount|payoff|per_diem|balance|dues|tax|fee|price|earnest/.test(field))
    return text.includes("?") ? null : text.replace(/[$,]/g, "");
  // A smudged digit is returned as null: the model must never complete it.
  return text.includes("?") ? null : text;
}

type Answer = { value: string | null; quote: string | null; page: number | null };

function lineFor(doc: DocumentFixture, field: string): { line: string; page: number } | null {
  const label = LABELS[field];
  for (const page of doc.pages) {
    const line = page.lines.find((l) => label !== undefined && l.includes(label));
    if (line !== undefined) return { line, page: page.page };
  }
  return null;
}

/** What a careful model would return for a document: each field copied from its line, or null. */
export function oracleRead(
  doc: DocumentFixture,
  fields: readonly string[],
  overrides: Record<string, string | null> = {},
): { fields: Record<string, Answer> } {
  const out: Record<string, Answer> = {};
  for (const field of fields) {
    const found = lineFor(doc, field);
    const label = LABELS[field];
    const value =
      field in overrides
        ? (overrides[field] ?? null)
        : found && label
          ? printedValue(field, found.line, label)
          : null;
    out[field] = { value, quote: found?.line ?? null, page: found?.page ?? null };
  }
  return { fields: out };
}

/** One read in three disagrees about a smudged routing number: it completed the missing digit. */
const READ_TWEAKS: Record<string, Partial<Record<number, Record<string, string | null>>>> = {
  "doc-payoff-cedar": { 1: { routing_number: "135792461" } },
};

const FIELDS_BY_FIXTURE_KIND: Record<DocumentFixture["kind"], string[]> = {
  "payoff-letter": [
    "payoff_amount",
    "per_diem",
    "good_through_date",
    "payee_name",
    "routing_number",
    "account_last_four",
    "loan_number",
  ],
  commitment: ["commitment_number", "effective_date", "proposed_insured", "policy_amount"],
  "wire-instructions": ["beneficiary_name", "bank_name", "routing_number", "account_last_four"],
  "hoa-statement": ["monthly_dues", "assessment_frequency", "balance_due", "payee_name"],
  "tax-bill": ["parcel_number", "tax_amount", "due_date"],
  "recording-fees": ["fee_estimate", "fee_final"],
  "purchase-contract": [
    "property_address",
    "buyer_name",
    "seller_name",
    "purchase_price",
    "earnest_money",
    "contract_date",
    "closing_date",
  ],
  "lien-search-report": [],
  "municipal-search-response": [],
  "assessor-record": [],
};

function asInput(doc: DocumentFixture): DocumentInput {
  return { id: doc.id, kind: doc.kind, pages: doc.pages };
}

/** Three reads of one document, keyed by the exact request the pipeline sends. */
export function recordReads(
  transport: RecordedTransport,
  doc: DocumentFixture,
  tweaks: Partial<Record<number, Record<string, string | null>>> = {},
): void {
  const fields = FIELDS_BY_FIXTURE_KIND[doc.kind];
  DEFAULT_READ_VARIANTS.forEach((variant, slot) => {
    const read = oracleRead(doc, fields, tweaks[slot]);
    transport.record(buildReadRequest(asInput(doc), variant), JSON.stringify(read));
  });
}

/** Three reads of every fixture document. */
export function recordDocumentReads(transport: RecordedTransport): void {
  for (const doc of listDocuments()) recordReads(transport, doc, READ_TWEAKS[doc.id]);
}

/** The hand-written inbox answer for every fixture email, keyed to this set of open files. */
export function recordInboxAnswers(
  transport: RecordedTransport,
  files: readonly FileSummary[],
): void {
  const answers = new Map(listEmailEvalCases().map((c) => [c.email.id, c.modelAnswer]));
  for (const email of listEmails()) {
    const answer = answers.get(email.id);
    if (answer === undefined) continue;
    transport.record(
      buildInboundRequest(
        { id: email.id, from: email.from, subject: email.subject, body: email.body },
        files,
      ),
      answer,
    );
  }
}

/**
 * The made-up resale package the demo reads. One policy ended in June, one ends in January and one
 * in March, so the demo shows an expired policy, one ending soon and one that is in force.
 */
export const DEMO_RESALE_OPTIONS: ResalePackageOptions = { duplicateInsurance: true };

/** The demo's resale package, as the pages the reader gets. */
export function demoResalePackage(): { fileName: string; pages: string[][] } {
  return {
    fileName: "Sample Ridge resale package (made up).pdf",
    pages: buildResalePackage(DEMO_RESALE_OPTIONS).pages,
  };
}

/** Both reads of the demo's resale package: the careful answer, copied from its printed lines. */
export function recordResaleReads(transport: RecordedTransport): void {
  const fixture = buildResalePackage(DEMO_RESALE_OPTIONS);
  const input = {
    id: RESALE_PACKAGE_ID,
    pages: fixture.pages.map((lines, index) => ({ page: index + 1, lines })),
  };
  const answer = JSON.stringify(resalePackageAnswer(fixture, DEMO_RESALE_OPTIONS));
  for (const variant of RESALE_VARIANTS) {
    transport.record(buildResaleRequest(input, variant), answer);
  }
}

/** A transport with every demo answer recorded. It never touches the network. */
export function createDemoTransport(files: readonly FileSummary[]): RecordedTransport {
  const transport = new RecordedTransport();
  recordDocumentReads(transport);
  recordResaleReads(transport);
  recordInboxAnswers(transport, files);
  return transport;
}
