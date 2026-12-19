export interface PaymentInstructions {
  payeeName: string;
  routingNumber: string;
  accountNumber: string;
}

/** Instructions a person verified by phone, with the time they were verified. */
export interface VerifiedInstructions extends PaymentInstructions {
  verifiedAt: string;
}

/** A call-back a person made and recorded. */
export interface CallBackRecord {
  /** The user id of the person who made the call. */
  verifiedBy: string;
  /** The number they dialled. It must be one already kept on the file. */
  phoneDialed: string;
  at: string;
}

/** One person's approval of a release, and the verified instructions it was given for. */
export interface ReleaseApproval {
  userId: string;
  /** What `instructionsKey` said of the verified instructions when the person approved. */
  instructions: string;
}

/** The three balances of a three-way reconciliation, in whole cents. Null means unknown. */
export interface ReconciliationTotals {
  bankCents: number | null;
  bookCents: number | null;
  subLedgerCents: number | null;
}

export interface ReleaseInput {
  /** The payee and account the release would send money to (for example, from a wire request). */
  requested: PaymentInstructions;
  /** The last verified instructions on file, or null if none. */
  verified: VerifiedInstructions | null;
  /** When new or changed instructions last arrived for this payee, or null if never changed. */
  instructionsChangedAt: string | null;
  /** Phone numbers kept on the file. Never a number taken from the email that asks for the change. */
  phonesOnFile: readonly string[];
  callBack: CallBackRecord | null;
  /**
   * Who typed in the phone number kept on the file and the payment instructions (a null is an entry
   * nobody is recorded for). The person who made the call-back cannot be one of them.
   */
  enteredBy: readonly (string | null)[];
  preparedBy: string;
  /**
   * Who approved, and for which verified instructions (see `instructionsKey`). An approval counts
   * only when it was given for exactly the verified instructions in this input, so a changed
   * account makes every earlier approval stop counting.
   */
  approvals: readonly ReleaseApproval[];
  reconciliation: ReconciliationTotals;
  /** YYYY-MM-DD, or null if unknown. */
  cdReceivedOn: string | null;
  consummationOn: string | null;
  /** True for a federal holiday. Injected; Sundays are handled here. */
  isHoliday(isoDate: string): boolean;
}

export const CHECK_NAMES = [
  "instructions-locked",
  "instructions-unchanged",
  "routing-number-valid",
  "call-back-verified",
  "dual-approval",
  "three-way-reconciliation",
  "cd-clock",
] as const;

export type CheckName = (typeof CHECK_NAMES)[number];

/**
 * pass: the check is satisfied.
 * held: a person must act first (verify, approve, supply a missing value). Nothing is wrong yet.
 * fail: the data is wrong or a rule is broken.
 */
export type CheckStatus = "pass" | "fail" | "held";

export interface GateCheck {
  name: CheckName;
  status: CheckStatus;
  /** Plain language. Account numbers appear only as their last four digits. */
  detail: string;
}

export interface ReleaseDecision {
  /** True only when every check passes. */
  canRelease: boolean;
  checks: GateCheck[];
}
