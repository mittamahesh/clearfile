import type { Cents, ToleranceBucket } from "@clearfile/rules";

/** "ready" means every number is known. "unknown" means a document has not been read yet. */
export type SectionStatus = "ready" | "unknown" | "not-applicable";

export interface PayoffView {
  status: SectionStatus;
  reason: string | null;
  quotedCents: Cents | null;
  perDiemCents: Cents | null;
  goodThrough: string | null;
  extraDays: number;
  extraInterestCents: Cents | null;
  /** The quoted payoff plus per diem for each day closing is after the good-through date. */
  totalCents: Cents | null;
  stale: boolean;
  estimateCents: Cents | null;
  varianceCents: Cents | null;
  /** The quote and page the payoff figure came from, for the review screen. */
  evidence: { quote: string; page: number } | null;
  display: {
    quoted: string;
    perDiem: string;
    extraInterest: string;
    total: string;
    estimate: string;
    variance: string;
  };
}

export interface ProrationView {
  status: SectionStatus;
  reason: string | null;
  totalCents: Cents | null;
  sellerShareCents: Cents | null;
  buyerShareCents: Cents | null;
  sellerDays: number | null;
  buyerDays: number | null;
  display: { total: string; seller: string; buyer: string };
}

export interface FeeLineView {
  id: string;
  label: string;
  bucket: ToleranceBucket;
  estimatedCents: Cents;
  finalCents: Cents;
  display: { estimated: string; final: string };
}

export interface FeesView {
  status: SectionStatus;
  reason: string | null;
  lines: FeeLineView[];
  tenPercent: {
    estimatedCents: Cents;
    finalCents: Cents;
    limitCents: Cents;
    overCents: Cents;
    overLimit: boolean;
  };
  zeroIncreaseCents: Cents;
  /** What the lender owes to cure everything over tolerance. */
  cureCents: Cents;
  creditsAppliedCents: Cents;
  /** Cure still to be credited. Zero when the credit has been added. */
  cureOutstandingCents: Cents;
  display: {
    tenEstimated: string;
    tenFinal: string;
    tenLimit: string;
    tenOver: string;
    cure: string;
    credits: string;
    cureOutstanding: string;
  };
}

export interface ClockView {
  status: "ready" | "unknown" | "blocked";
  cdReceivedOn: string | null;
  earliestClosingDate: string | null;
  closingDate: string;
  /** A credit that only lowers a charge never restarts the three-day wait. */
  restartedByCredit: false;
  reason: string;
}

export interface TrustView {
  status: "ready" | "blocked";
  balanced: boolean;
  adjustedBankCents: Cents;
  bookCents: Cents;
  clientTotalCents: Cents;
  fileLedgerCents: Cents;
  reason: string;
  display: { bank: string; book: string; clients: string; file: string };
}

export interface SettlementView {
  fileId: string;
  address: string;
  closingDate: string;
  payoff: PayoffView;
  propertyTax: ProrationView;
  hoa: ProrationView;
  fees: FeesView;
  clock: ClockView;
  trust: TrustView;
  /** Why the settlement cannot be signed off yet. Empty means it can. */
  signOffBlockers: string[];
  canSignOff: boolean;
  /** Who signed the settlement off, and when. Null until a closer or manager does. */
  signedOff: { userId: string; at: string } | null;
}
