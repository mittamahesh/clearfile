import { formatDate, formatMoney } from "./format";
import type { DocumentFixture } from "./types";

/** The line each field sits on, by prefix. Builders and the evaluation set share these. */
export const LABELS = {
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
} as const;

export type PayoffParams = {
  id: string;
  fileId: string | null;
  servicer: string;
  loan: string;
  borrower: string;
  property: string;
  principal: string;
  rate: string;
  payoff: string;
  perDiem: string;
  goodThrough: string;
  routing: string;
  accountEnding: string;
  bank?: string;
};

export function payoffLetter(p: PayoffParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "payoff-letter",
    title: `Payoff statement from ${p.servicer}`,
    pages: [
      {
        page: 1,
        lines: [
          p.servicer,
          "PAYOFF STATEMENT",
          `${LABELS.loan_number} ${p.loan}`,
          `Borrower: ${p.borrower}`,
          `Property: ${p.property}`,
          "Statement date: December 14, 2026",
          `Unpaid principal balance: ${formatMoney(p.principal)}`,
          `Interest rate: ${p.rate}%`,
          `${LABELS.payoff_amount} ${formatMoney(p.payoff)}`,
          `${LABELS.per_diem} after the good-through date: ${formatMoney(p.perDiem)}`,
          `${LABELS.good_through_date} ${formatDate(p.goodThrough)}.`,
        ],
      },
      {
        page: 2,
        lines: [
          "WIRE INSTRUCTIONS",
          `${LABELS.payee_name} ${p.servicer}`,
          `${LABELS.bank_name} ${p.bank ?? "First Bank"}`,
          `${LABELS.routing_number} ${p.routing}`,
          `${LABELS.account_last_four} ${p.accountEnding}`,
          "Verify these instructions by calling (555) 010-0142 before sending funds.",
        ],
      },
    ],
  };
}

export type CommitmentParams = {
  id: string;
  fileId: string | null;
  number: string;
  effective: string;
  insured: string;
  amount: string;
};

export function commitment(p: CommitmentParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "commitment",
    title: "Title insurance commitment",
    pages: [
      {
        page: 1,
        lines: [
          "Maple Title Insurance Commitment (fictional)",
          `${LABELS.commitment_number} ${p.number}`,
          `${LABELS.effective_date} ${formatDate(p.effective)}`,
          `${LABELS.proposed_insured} ${p.insured}`,
          `${LABELS.policy_amount} ${formatMoney(p.amount)}`,
        ],
      },
      {
        page: 2,
        lines: ["Schedule B requirements are listed on this page.", "Page intentionally brief."],
      },
    ],
  };
}

export type HoaParams = {
  id: string;
  fileId: string | null;
  due: string;
  monthly: string;
  payee: string;
};

export function hoaStatement(p: HoaParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "hoa-statement",
    title: "HOA statement of account",
    pages: [
      {
        page: 1,
        lines: [
          `${p.payee} Owners Association (fictional)`,
          `${LABELS.monthly_dues} ${formatMoney(p.monthly)}`,
          `${LABELS.balance_due} ${formatMoney(p.due)}`,
          `${LABELS.payee_name} ${p.payee}`,
        ],
      },
    ],
  };
}

export type TaxParams = {
  id: string;
  fileId: string | null;
  amount: string;
  due: string;
  parcel: string;
};

export function taxBill(p: TaxParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "tax-bill",
    title: "County property tax bill",
    pages: [
      {
        page: 1,
        lines: [
          "Example County Tax Collector (fictional)",
          `${LABELS.parcel_number} ${p.parcel}`,
          `${LABELS.tax_amount} ${formatMoney(p.amount)}`,
          `${LABELS.due_date} ${formatDate(p.due)}`,
        ],
      },
    ],
  };
}

export type FeesParams = {
  id: string;
  fileId: string | null;
  estimate: string;
  final: string;
};

export function recordingFees(p: FeesParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "recording-fees",
    title: "Recording fee schedule",
    pages: [
      {
        page: 1,
        lines: [
          "Example County Recorder (fictional)",
          `${LABELS.fee_estimate} ${formatMoney(p.estimate)}`,
          `${LABELS.fee_final} ${formatMoney(p.final)}`,
        ],
      },
    ],
  };
}

export type ContractParams = {
  id: string;
  fileId: string | null;
  price: string;
  closingLine: string;
  buyer: string;
  /** The lines below are printed only when given: a contract may not carry them. */
  property?: string;
  seller?: string;
  /** Earnest money, as a plain decimal like 5000.00. */
  earnest?: string;
  /** The contract date as YYYY-MM-DD. */
  contractDate?: string;
};

/** `closingLine` is free text so a contract can carry an ambiguous closing date. */
export function purchaseContract(p: ContractParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "purchase-contract",
    title: "Residential purchase contract",
    pages: [
      {
        page: 1,
        lines: [
          "Residential Purchase Contract (fictional)",
          ...(p.property === undefined ? [] : [`${LABELS.property_address} ${p.property}`]),
          `${LABELS.buyer_name} ${p.buyer}`,
          ...(p.seller === undefined ? [] : [`${LABELS.seller_name} ${p.seller}`]),
          `${LABELS.purchase_price} ${formatMoney(p.price)}`,
          ...(p.earnest === undefined ? [] : [`${LABELS.earnest_money} ${formatMoney(p.earnest)}`]),
          ...(p.contractDate === undefined
            ? []
            : [`${LABELS.contract_date} ${formatDate(p.contractDate)}.`]),
        ],
      },
      { page: 2, lines: [`${LABELS.closing_date} ${p.closingLine}`] },
    ],
  };
}

export type WireParams = {
  id: string;
  fileId: string | null;
  bank: string;
  routing: string;
  accountEnding: string;
  beneficiary: string;
};

export function wireInstructions(p: WireParams): DocumentFixture {
  return {
    id: p.id,
    fileId: p.fileId,
    kind: "wire-instructions",
    title: "Wire instructions",
    pages: [
      {
        page: 1,
        lines: [
          "WIRE INSTRUCTIONS",
          `${LABELS.beneficiary_name} ${p.beneficiary}`,
          `${LABELS.bank_name} ${p.bank}`,
          `${LABELS.routing_number} ${p.routing}`,
          `${LABELS.account_last_four} ${p.accountEnding}`,
        ],
      },
    ],
  };
}
