import type { CheckName, CheckStatus } from "@clearfile/core";

/** The seven checks in the words a title processor would use. */
export const CHECK_TITLES: Record<CheckName, string> = {
  "instructions-locked": "Payee and account match what was verified",
  "instructions-unchanged": "Nothing changed since the last phone check",
  "routing-number-valid": "Routing number is valid",
  "call-back-verified": "Verified by phone, on a number already on file",
  "dual-approval": "Two other people approve",
  "three-way-reconciliation": "Trust account balances",
  "cd-clock": "Three-day Closing Disclosure wait is met",
};

export type CheckTone = "clear" | "review" | "held";

/** Passed is green, held (a person has to act) is amber, failed (something is wrong) is red. */
export const CHECK_CHIPS: Record<CheckStatus, { tone: CheckTone; label: string }> = {
  pass: { tone: "clear", label: "Passed" },
  held: { tone: "review", label: "Held" },
  fail: { tone: "held", label: "Failed" },
};

export const LOCK_COPY =
  "Money only moves after every check below passes. The assistant can hold a payment, but it can never release one.";

/** What a person is told once a release is authorised. Nothing here pays: the bank portal sends the funds. */
export const AUTHORISED_COPY = "Release authorised. Funds are sent by the bank portal.";
