// The "Try a sample file" documents: one made-up resale purchase, as pages of printed lines, so a new
// office can see the product work before it has a real file. Every name, address, number and account
// below is invented (example.test emails, 555 phone numbers, made-up accounts). Nothing here is a copy
// of any real document, and none of it is read by a model: the app answers from recorded answers.
//
// The set is built for a "today", because a closing date a few days away is what makes a requirement
// late. The same `today` always gives the same documents.
import { commitment, payoffLetter, purchaseContract, taxBill, wireInstructions } from "./builders";
import { ans, type Gold } from "./eval-liens-helpers";
import { formatDate } from "./format";
import {
  buildResalePackage,
  type ResalePackage,
  type ResalePackageOptions,
} from "./resale-package";
import type { DocumentKind } from "./types";

export const SAMPLE_ADDRESS = "481 Juniper Row, Exampleton, TX 78999";
export const SAMPLE_BUYER = "Rowan Vale";
export const SAMPLE_SELLER = "Imani Okafor";
/** The order number of the sample file. The app knows a sample file by this prefix. */
export const SAMPLE_ORDER_PREFIX = "SAMPLE-";

const PRICE = "412000.00";
const LENDER = "Cedarline Mortgage Servicing";
const LENDER_PHONE_ON_FILE = "555-010-0188";
const PARCEL = "PN-0481-2207";
/** The account the lender's earlier wire sheet named, verified by phone. It ends in 7316. */
const VERIFIED_ROUTING = "135792461";
const VERIFIED_ACCOUNT = "****7316";

/** Adds whole days to a YYYY-MM-DD date. */
export function plusDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type SampleDocument = {
  /** A stable name for the document inside the set. */
  key: string;
  fileName: string;
  /** The kind of document, which is what a person says when they upload one. */
  kind: DocumentKind;
  pages: string[][];
  /**
   * The careful reading, copied from the printed lines. Absent when the line labels in
   * `builders.ts` are enough to work it out.
   */
  gold?: Gold;
};

export type SampleFileSet = {
  today: string;
  closingDate: string;
  order: {
    orderNumber: string;
    lenderName: string;
    /** The number kept on the file for call-backs. It differs from the one printed on the wire sheet. */
    lenderPhone: string;
    loanNumber: string;
    /** What the order expected the payoff to be, in cents. */
    payoffEstimateCents: number;
    loanPrincipalCents: number;
    rateThousandthsPercent: number;
  };
  /** The wire instructions a person verified earlier. The lender's new sheet names another account. */
  verifiedWire: {
    payeeName: string;
    routingNumber: string;
    accountNumber: string;
    verifiedAt: string;
  };
  /** In the order they are read. The contract comes first: it opens the file. */
  documents: SampleDocument[];
  resale: { fileName: string; package: ResalePackage; options: ResalePackageOptions };
};

const pagesOf = (fixture: { pages: { lines: string[] }[] }): string[][] =>
  fixture.pages.map((page) => [...page.lines]);

function contract(today: string, closing: string): SampleDocument {
  const base = purchaseContract({
    id: "sample-contract",
    fileId: null,
    property: SAMPLE_ADDRESS,
    buyer: SAMPLE_BUYER,
    seller: SAMPLE_SELLER,
    price: PRICE,
    earnest: "8000.00",
    contractDate: plusDays(today, -12),
    closingLine: `${formatDate(closing)}.`,
  });
  const pages = pagesOf(base);
  pages[0]?.push(
    "Buyer's lender: Juniper Ridge Credit Union (example)",
    "Listing agent: Tavi Brennan, Example Realty, tavi@example.test, 555-010-0111",
    "Title company: Example Title Office",
  );
  return {
    key: "contract",
    fileName: "Purchase contract - 481 Juniper Row.pdf",
    kind: "purchase-contract",
    pages,
  };
}

function commitmentDoc(today: string): SampleDocument {
  const base = commitment({
    id: "sample-commitment",
    fileId: null,
    number: "CM-26-7712",
    effective: plusDays(today, -6),
    insured: SAMPLE_BUYER,
    amount: PRICE,
  });
  const pages = pagesOf(base);
  pages[1] = [
    "Schedule B, Part I: Requirements",
    "1. Pay the seller's existing mortgage in full and record a release of the deed of trust.",
    "Schedule B, Part II: Exceptions",
    "1. Utility easement, ten feet wide along the rear lot line, recorded in Plat Book 12, page 40.",
  ];
  return {
    key: "commitment",
    fileName: "Title commitment - 481 Juniper Row.pdf",
    kind: "commitment",
    pages,
  };
}

const LIEN_HEAD = [
  "COMBINED MUNICIPAL LIEN SEARCH REPORT (fictional)",
  "Example County Records Service",
  `Property address: ${SAMPLE_ADDRESS}`,
  `Parcel ID: ${PARCEL}`,
];

function lienDoc(today: string): SampleDocument {
  const reportDate = `Report date: ${formatDate(plusDays(today, -4))}`;
  const lines = [
    ...LIEN_HEAD,
    reportDate,
    "Current tax year: 2026",
    "PROPERTY TAXES",
    "Tax Year   Amount   Status",
    "2026 Property Taxes   $6,120.50   PAID",
    "2025 Property Taxes   $5,988.00   PAID",
    "PRIOR YEARS TAXES OWED",
    "NO",
    "UTILITIES",
    "PAID",
    "PERMITS",
    "NO OPEN PERMITS",
    "CODE ENFORCEMENT",
    "Status: NO VIOLATIONS OR LIENS",
    "SPECIAL ASSESSMENTS",
    "NONE",
  ];
  const recorded = [
    "RECORDED INSTRUMENTS",
    `Deed of trust to ${LENDER}, $195,000.00, recorded March 3, 2021: OPEN`,
    "Judgments, mechanic's liens and tax liens: none found",
  ];
  const gold: Gold = {
    property_address: ans(SAMPLE_ADDRESS, `Property address: ${SAMPLE_ADDRESS}`),
    parcel_id: ans(PARCEL, `Parcel ID: ${PARCEL}`),
    as_of_date: ans(plusDays(today, -4), reportDate),
    current_tax_year: ans("2026", "Current tax year: 2026"),
    tax_status_current_year: ans("paid", "2026 Property Taxes   $6,120.50   PAID"),
    prior_years_taxes_owed: ans("no", "PRIOR YEARS TAXES OWED\nNO"),
    utility_status: ans("paid", "UTILITIES\nPAID"),
    permit_status: ans("no-open-permits", "PERMITS\nNO OPEN PERMITS"),
    code_enforcement_status: ans("none", "CODE ENFORCEMENT\nStatus: NO VIOLATIONS OR LIENS"),
    special_assessment_status: ans("none", "SPECIAL ASSESSMENTS\nNONE"),
  };
  return {
    key: "lien-search",
    fileName: "Lien search report - 481 Juniper Row.pdf",
    kind: "lien-search-report",
    pages: [lines, recorded],
    gold,
  };
}

function assessorDoc(): SampleDocument {
  const headings = "Year   Market Value   Assessed Value   Taxable Value";
  const row = "2026   $436,000.00   $421,000.00   $410,000.00";
  const lines = [
    "EXAMPLE COUNTY PROPERTY APPRAISER (fictional)",
    "Property record",
    `Parcel ID: ${PARCEL}`,
    `Owner: ${SAMPLE_SELLER}`,
    `Property address: ${SAMPLE_ADDRESS}`,
    "Legal description: LOT 14 BLOCK 3 JUNIPER ROW ESTATES",
    "Current tax year: 2026",
    headings,
    row,
    "2025   $419,000.00   $405,000.00   $392,000.00",
    "2024   $401,000.00   $390,000.00   $380,000.00",
  ];
  const gold: Gold = {
    parcel_id: ans(PARCEL, `Parcel ID: ${PARCEL}`),
    owner_name: ans(SAMPLE_SELLER, `Owner: ${SAMPLE_SELLER}`),
    property_address: ans(SAMPLE_ADDRESS, `Property address: ${SAMPLE_ADDRESS}`),
    legal_description: ans(
      "LOT 14 BLOCK 3 JUNIPER ROW ESTATES",
      "Legal description: LOT 14 BLOCK 3 JUNIPER ROW ESTATES",
    ),
    current_tax_year: ans("2026", "Current tax year: 2026"),
    market_value_current_year: ans("436000.00", `${headings}\n${row}`),
    taxable_value_current_year: ans("410000.00", `${headings}\n${row}`),
  };
  return {
    key: "assessor",
    fileName: "Assessor record - 481 Juniper Row.pdf",
    kind: "assessor-record",
    pages: [lines],
    gold,
  };
}

function taxDoc(today: string): SampleDocument {
  const base = taxBill({
    id: "sample-tax",
    fileId: null,
    parcel: PARCEL,
    amount: "6120.50",
    due: plusDays(today, 40),
  });
  return {
    key: "tax-bill",
    fileName: "Tax bill - 481 Juniper Row.pdf",
    kind: "tax-bill",
    pages: pagesOf(base),
  };
}

function payoffDoc(today: string, closing: string): SampleDocument {
  const base = payoffLetter({
    id: "sample-payoff",
    fileId: null,
    servicer: LENDER,
    loan: "CM-0048100",
    borrower: SAMPLE_SELLER,
    property: SAMPLE_ADDRESS,
    principal: "195000.00",
    rate: "6.750",
    // $5,517.46 above the $198,400.00 the order expected.
    payoff: "203917.46",
    perDiem: "36.06",
    goodThrough: plusDays(closing, 2),
    routing: VERIFIED_ROUTING,
    // The account changed: the earlier verified wire ends in 7316.
    accountEnding: "2058",
    bank: "Cedarline Bank",
  });
  const pages = pagesOf(base);
  pages[0] = (pages[0] ?? []).map((line) =>
    line.startsWith("Statement date:")
      ? `Statement date: ${formatDate(plusDays(today, -2))}`
      : line,
  );
  return {
    key: "payoff",
    fileName: "Mortgage payoff letter - 481 Juniper Row.pdf",
    kind: "payoff-letter",
    pages,
  };
}

function wireDoc(): SampleDocument {
  const base = wireInstructions({
    id: "sample-wire",
    fileId: null,
    beneficiary: LENDER,
    bank: "Cedarline Bank",
    routing: VERIFIED_ROUTING,
    accountEnding: "2058",
  });
  const pages = pagesOf(base);
  pages[0]?.push("Questions about this wire: call 555-010-0199 (new payoff desk)");
  return {
    key: "wire",
    fileName: "Payoff wire instructions - 481 Juniper Row.pdf",
    kind: "wire-instructions",
    pages,
  };
}

/** The made-up HOA resale package: a balance over one assessment, a special assessment, two payment addresses. */
function resalePackage(today: string): SampleFileSet["resale"] {
  const options: ResalePackageOptions = {
    property: SAMPLE_ADDRESS,
    specialAssessment: "$1,800.00 approved for roof repairs, due in four equal installments",
    signedOn: plusDays(today, -5),
    generalLiabilityExpires: plusDays(today, 300),
    propertyExpires: plusDays(today, 200),
    umbrellaExpires: plusDays(today, 380),
  };
  return {
    fileName: "HOA resale package - 481 Juniper Row.pdf",
    package: buildResalePackage(options),
    options,
  };
}

/** The whole sample, for a given "today" (YYYY-MM-DD). The closing is nine days later. */
export function buildSampleFile(today: string): SampleFileSet {
  const closingDate = plusDays(today, 9);
  return {
    today,
    closingDate,
    order: {
      orderNumber: `${SAMPLE_ORDER_PREFIX}0001`,
      lenderName: LENDER,
      lenderPhone: LENDER_PHONE_ON_FILE,
      loanNumber: "CM-0048100",
      payoffEstimateCents: 19_840_000,
      loanPrincipalCents: 19_500_000,
      rateThousandthsPercent: 6750,
    },
    verifiedWire: {
      payeeName: LENDER,
      routingNumber: VERIFIED_ROUTING,
      accountNumber: VERIFIED_ACCOUNT,
      verifiedAt: `${plusDays(today, -25)}T16:00:00.000Z`,
    },
    documents: [
      contract(today, closingDate),
      commitmentDoc(today),
      lienDoc(today),
      assessorDoc(),
      taxDoc(today),
      payoffDoc(today, closingDate),
      wireDoc(),
    ],
    resale: resalePackage(today),
  };
}
