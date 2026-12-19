import {
  commitment,
  hoaStatement,
  payoffLetter,
  purchaseContract,
  recordingFees,
  taxBill,
  wireInstructions,
} from "./builders";
import type { DocumentFixture } from "./types";

/** 123 Maple St: a clean payoff letter, $1,900.18 above the $210,500.00 estimate. */
export const PAYOFF_MAPLE = payoffLetter({
  id: "doc-payoff-maple",
  fileId: "file-123-maple",
  servicer: "Harbor Mortgage Servicing",
  loan: "HM-0048213",
  borrower: "R. Lindqvist",
  property: "123 Maple St",
  principal: "209000.00",
  rate: "6.710",
  payoff: "212400.18",
  perDiem: "38.42",
  goodThrough: "2026-12-21",
  routing: "135792461",
  accountEnding: "9082",
});

/** 77 Elm St: the stated per diem is far from what the stated rate and balance produce. */
export const PAYOFF_ELM_PER_DIEM_MISMATCH = payoffLetter({
  id: "doc-payoff-elm",
  fileId: "file-77-elm",
  servicer: "Cedar Credit Union",
  loan: "CCU-5521904",
  borrower: "K. Brandt",
  property: "77 Elm St",
  principal: "184000.00",
  rate: "6.710",
  payoff: "187350.44",
  perDiem: "83.83",
  goodThrough: "2026-12-28",
  routing: "246813572",
  accountEnding: "5120",
  bank: "Cedar Credit Union",
});

/** 9 Cedar Ct: one digit of the routing number is smudged and unreadable. */
export const PAYOFF_CEDAR_SMUDGED_ROUTING = payoffLetter({
  id: "doc-payoff-cedar",
  fileId: "file-9-cedar",
  servicer: "Lakeside Federal",
  loan: "LF-3309175",
  borrower: "D. Ostrowski",
  property: "9 Cedar Ct",
  principal: "301500.00",
  rate: "5.980",
  payoff: "305112.37",
  perDiem: "49.40",
  goodThrough: "2027-01-12",
  routing: "13579?461",
  accountEnding: "7716",
  bank: "Lakeside Federal",
});

export const COMMITMENT_BIRCH = commitment({
  id: "doc-commitment-birch",
  fileId: "file-310-birch",
  number: "CM-26-5810",
  effective: "2026-12-10",
  insured: "Alex Chen",
  amount: "415000.00",
});

/** The closing date is ambiguous on purpose: two dates, no decision. */
export const CONTRACT_BIRCH = purchaseContract({
  id: "doc-contract-birch",
  fileId: "file-310-birch",
  price: "415000.00",
  closingLine: "January 8, 2027 or January 11, 2027, whichever the lender confirms.",
  buyer: "Alex Chen",
  property: "310 Birch Ln",
  seller: "Greta Holloway",
  earnest: "8000.00",
  contractDate: "2026-12-12",
});

export const HOA_OAK = hoaStatement({
  id: "doc-hoa-oak",
  fileId: "file-48-oak",
  due: "108.38",
  monthly: "54.19",
  payee: "Oak Ridge",
});

export const TAX_OAK = taxBill({
  id: "doc-tax-oak",
  fileId: "file-48-oak",
  amount: "5712.00",
  due: "2026-12-31",
  parcel: "PN-0044-1187",
});

/** 48 Oak Ave: final recording fees are $6.00 over the 10% limit on the $320.00 estimate. */
export const FEES_OAK = recordingFees({
  id: "doc-fees-oak",
  fileId: "file-48-oak",
  estimate: "320.00",
  final: "358.00",
});

export const WIRE_MAPLE_ORIGINAL = wireInstructions({
  id: "doc-wire-maple-original",
  fileId: "file-123-maple",
  bank: "First Bank",
  routing: "135792461",
  accountEnding: "9082",
  beneficiary: "Harbor Mortgage Servicing",
});

/** The same bank and routing number, but the account now ends in 4417. */
export const WIRE_MAPLE_CHANGED = wireInstructions({
  id: "doc-wire-maple-changed",
  fileId: "file-123-maple",
  bank: "First Bank",
  routing: "135792461",
  accountEnding: "4417",
  beneficiary: "Harbor Mortgage Servicing",
});

export const DOCUMENTS: DocumentFixture[] = [
  PAYOFF_MAPLE,
  PAYOFF_ELM_PER_DIEM_MISMATCH,
  PAYOFF_CEDAR_SMUDGED_ROUTING,
  COMMITMENT_BIRCH,
  CONTRACT_BIRCH,
  HOA_OAK,
  TAX_OAK,
  FEES_OAK,
  WIRE_MAPLE_ORIGINAL,
  WIRE_MAPLE_CHANGED,
];
