export type FlagSeverity = "high" | "medium" | "info";

/** One printed value a flag stands on, with where it was printed. */
export type FlagEvidence = {
  label: string;
  value: string | null;
  quote: string | null;
  page: number | null;
};

/** Something a person should look at. A flag never changes a value and never marks anything verified. */
export type ResaleFlag = {
  code: string;
  severity: FlagSeverity;
  title: string;
  detail: string;
  evidence: FlagEvidence[];
};

/**
 * Said with every flag about where money goes. The same rule as the money gate: a changed or
 * doubtful payee is held until a person phones a number already trusted, never one printed here.
 */
export const VERIFY_BY_PHONE =
  "Do not pay or wire from anything in this package. Verify by phone to a number you already trust (one already on file, never one printed in this package). Clearfile does not mark anything verified: only a person who makes the call can.";
