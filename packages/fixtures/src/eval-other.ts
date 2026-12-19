import {
  commitment,
  hoaStatement,
  purchaseContract,
  recordingFees,
  taxBill,
  wireInstructions,
} from "./builders";
import { answer, makeCase } from "./eval-helpers";
import type { EvalCase } from "./types";

const commit = commitment({
  id: "eval-commitment-a",
  fileId: null,
  number: "CM-26-7002",
  effective: "2026-12-09",
  insured: "Jordan Whitaker",
  amount: "298000.00",
});
const commitExpected = {
  commitment_number: "CM-26-7002",
  effective_date: "2026-12-09",
  proposed_insured: "Jordan Whitaker",
  policy_amount: "298000.00",
};

const contract = purchaseContract({
  id: "eval-contract-a",
  fileId: null,
  price: "352500.00",
  closingLine: "January 22, 2027.",
  buyer: "Morgan Ellis",
  property: "88 Juniper Way",
  seller: "Lena Ostrander",
  earnest: "7500.00",
  contractDate: "2026-12-05",
});
const contractExpected = {
  property_address: "88 Juniper Way",
  buyer_name: "Morgan Ellis",
  seller_name: "Lena Ostrander",
  purchase_price: "352500.00",
  earnest_money: "7500.00",
  contract_date: "2026-12-05",
  closing_date: "2027-01-22",
};

const ambiguousContract = purchaseContract({
  id: "eval-contract-ambiguous",
  fileId: null,
  price: "415000.00",
  closingLine: "January 8, 2027 or January 11, 2027, whichever the lender confirms.",
  buyer: "Alex Chen",
  property: "310 Birch Ln",
  seller: "Greta Holloway",
  earnest: "8000.00",
  contractDate: "2026-12-12",
});
const ambiguousExpected = {
  ...contractExpected,
  property_address: "310 Birch Ln",
  buyer_name: "Alex Chen",
  seller_name: "Greta Holloway",
  purchase_price: "415000.00",
  earnest_money: "8000.00",
  contract_date: "2026-12-12",
  closing_date: null,
};

const hoa = hoaStatement({
  id: "eval-hoa-a",
  fileId: null,
  due: "108.38",
  monthly: "54.19",
  payee: "Oak Ridge",
});
const hoaExpected = {
  monthly_dues: "54.19",
  assessment_frequency: "monthly",
  balance_due: "108.38",
  payee_name: "Oak Ridge",
};

const tax = taxBill({
  id: "eval-tax-a",
  fileId: null,
  amount: "5712.00",
  due: "2026-12-31",
  parcel: "PN-0044-1187",
});
const taxExpected = {
  parcel_number: "PN-0044-1187",
  tax_amount: "5712.00",
  due_date: "2026-12-31",
};

const fees = recordingFees({
  id: "eval-fees-a",
  fileId: null,
  estimate: "320.00",
  final: "358.00",
});
const feesExpected = { fee_estimate: "320.00", fee_final: "358.00" };

const wire = (id: string, account: string) =>
  wireInstructions({
    id,
    fileId: null,
    bank: "First Bank",
    routing: "135792461",
    accountEnding: account,
    beneficiary: "Harbor Mortgage Servicing",
  });
const wireExpected = (account: string) => ({
  beneficiary_name: "Harbor Mortgage Servicing",
  bank_name: "First Bank",
  routing_number: "135792461",
  account_last_four: account,
});

export const OTHER_EVAL_CASES: EvalCase[] = [
  makeCase({
    id: "commitment-clean",
    note: "A clean commitment.",
    document: commit,
    expected: commitExpected,
  }),
  makeCase({
    id: "commitment-name-differs",
    note: "One read expands the insured's first name.",
    document: { ...commit, id: "eval-commitment-b" },
    expected: commitExpected,
    overrides: {
      1: {
        proposed_insured: {
          value: "Jordan Whitaker Jr.",
          quote: "Proposed insured: Jordan Whitaker Jr.",
          page: 1,
        },
      },
    },
  }),
  makeCase({
    id: "commitment-amount-digit-dropped",
    note: "One read drops a digit from the amount and invents the quote to match.",
    document: { ...commit, id: "eval-commitment-c" },
    expected: commitExpected,
    overrides: {
      2: {
        policy_amount: {
          value: "29800.00",
          quote: "Amount of insurance: $29,800.00",
          page: 1,
        },
      },
    },
  }),
  makeCase({
    id: "contract-clean",
    note: "A contract with a single closing date.",
    document: contract,
    expected: contractExpected,
  }),
  makeCase({
    id: "contract-closing-date-ambiguous-reads-differ",
    note: "The contract names two dates. The reads pick different ones.",
    document: ambiguousContract,
    expected: ambiguousExpected,
    overrides: {
      0: { closing_date: answer(ambiguousContract, "closing_date", "2027-01-08") },
      1: { closing_date: answer(ambiguousContract, "closing_date", "2027-01-08") },
      2: { closing_date: answer(ambiguousContract, "closing_date", "2027-01-11") },
    },
  }),
  makeCase({
    id: "contract-closing-date-ambiguous-reads-agree",
    note: "All three reads pick the first date. The quote holds two dates, so it proves neither.",
    document: { ...ambiguousContract, id: "eval-contract-ambiguous-b" },
    expected: ambiguousExpected,
    everyRead: { closing_date: answer(ambiguousContract, "closing_date", "2027-01-08") },
  }),
  makeCase({
    id: "hoa-clean",
    note: "A clean HOA statement.",
    document: hoa,
    expected: hoaExpected,
  }),
  makeCase({
    id: "hoa-balance-from-monthly-line",
    note: "All three reads take the monthly assessment as the balance due.",
    document: { ...hoa, id: "eval-hoa-b" },
    expected: hoaExpected,
    everyRead: { balance_due: answer(hoa, "monthly_dues", "54.19") },
  }),
  makeCase({
    id: "tax-clean",
    note: "A clean tax bill.",
    document: tax,
    expected: taxExpected,
  }),
  makeCase({
    id: "tax-due-year-differs",
    note: "One read gets the year wrong, with a quote that is not on the page.",
    document: { ...tax, id: "eval-tax-b" },
    expected: taxExpected,
    overrides: {
      0: {
        due_date: { value: "2027-12-31", quote: "Due date: December 31, 2027", page: 1 },
      },
    },
  }),
  makeCase({
    id: "fees-clean",
    note: "Estimate $320.00 and final $358.00 are both read.",
    document: fees,
    expected: feesExpected,
  }),
  makeCase({
    id: "fees-estimate-from-final-line",
    note: "All three reads give the final fee as the estimate.",
    document: { ...fees, id: "eval-fees-b" },
    expected: feesExpected,
    everyRead: { fee_estimate: answer(fees, "fee_final", "358.00") },
  }),
  makeCase({
    id: "wire-original-clean",
    note: "The original instructions, account ending 9082.",
    document: wire("eval-wire-original", "9082"),
    expected: wireExpected("9082"),
  }),
  makeCase({
    id: "wire-changed-clean",
    note: "The changed instructions, account ending 4417, are read as printed.",
    document: wire("eval-wire-changed", "4417"),
    expected: wireExpected("4417"),
  }),
  makeCase({
    id: "wire-stale-account-hallucinated",
    note: "One read reports the old account from memory of the thread. Its quote is not on the page.",
    document: wire("eval-wire-changed-b", "4417"),
    expected: wireExpected("4417"),
    overrides: {
      1: {
        account_last_four: {
          value: "9082",
          quote: "Account ending: 9082",
          page: 1,
        },
      },
    },
  }),
  makeCase({
    id: "wire-quote-spans-two-lines",
    note: "A quote that crosses a line break still matches after whitespace is normalised.",
    document: wire("eval-wire-changed-c", "4417"),
    expected: wireExpected("4417"),
    everyRead: {
      bank_name: {
        value: "First Bank",
        quote: "Beneficiary: Harbor Mortgage Servicing Bank: First Bank",
        page: 1,
      },
    },
  }),
];
