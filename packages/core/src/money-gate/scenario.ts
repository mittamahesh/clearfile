import { instructionsKey } from "./instructions";
import type { ReleaseInput, VerifiedInstructions } from "./types";

/** A known-good routing number for tests (passes the check digit). Synthetic, not a real bank's. */
export const VALID_ROUTING = "123456780";

/** US federal holidays used in tests. */
export const HOLIDAYS = new Set(["2026-01-01", "2026-05-25", "2026-07-03", "2026-12-25"]);
export const isHoliday = (date: string): boolean => HOLIDAYS.has(date);

/** The verified instructions of {@link cleanRelease}. */
export const CLEAN_VERIFIED: VerifiedInstructions = {
  payeeName: "First Bank",
  routingNumber: VALID_ROUTING,
  accountNumber: "5550019082",
  verifiedAt: "2026-03-10T15:00:00.000Z",
};

/** Approvals by these people, each given for exactly these verified instructions. */
export function approvalsFor(
  verified: VerifiedInstructions,
  userIds: readonly string[],
): ReleaseInput["approvals"] {
  return userIds.map((userId) => ({ userId, instructions: instructionsKey(verified) }));
}

/**
 * Everything is in order: verified instructions match, call-back done, two approvers,
 * books balance, the CD clock is met. Tests change one thing at a time.
 */
export function cleanRelease(): ReleaseInput {
  const verified = CLEAN_VERIFIED;
  return {
    requested: {
      payeeName: "First Bank",
      routingNumber: VALID_ROUTING,
      accountNumber: "5550019082",
    },
    verified,
    instructionsChangedAt: null,
    phonesOnFile: ["555-010-3000"],
    callBack: {
      verifiedBy: "user-cleo",
      phoneDialed: "(555) 010-3000",
      at: "2026-03-10T15:00:00.000Z",
    },
    enteredBy: [],
    preparedBy: "user-pat",
    approvals: approvalsFor(verified, ["user-cleo", "user-max"]),
    reconciliation: { bankCents: 20_190_018, bookCents: 20_190_018, subLedgerCents: 20_190_018 },
    cdReceivedOn: "2026-03-11",
    consummationOn: "2026-03-16",
    isHoliday,
  };
}

/**
 * The demo story: a wire-change email arrives for First Bank, with account ending 4417,
 * while the verified instructions on file end in 9082. Everything else is in order.
 */
export function wireChangeScenario(): ReleaseInput {
  const base = cleanRelease();
  return {
    ...base,
    requested: { ...base.requested, accountNumber: "5550014417" },
    instructionsChangedAt: "2026-03-12T09:30:00.000Z",
    // A person already phoned the number on file about this change. The verified record is
    // not updated yet, so the release is still held.
    callBack: {
      verifiedBy: "user-cleo",
      phoneDialed: "555-010-3000",
      at: "2026-03-12T14:00:00.000Z",
    },
  };
}
