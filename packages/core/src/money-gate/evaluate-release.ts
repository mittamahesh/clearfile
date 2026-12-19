import { checkCallBack, checkDualApproval } from "./approvals";
import { checkCdClock } from "./cd-clock";
import {
  checkInstructionsLocked,
  checkInstructionsUnchanged,
  checkRouting,
  instructionsKey,
} from "./instructions";
import { checkReconciliation } from "./reconciliation";
import type { ReleaseDecision, ReleaseInput } from "./types";

/**
 * Runs every check and reports each one. `canRelease` is true only when every check passes.
 * Nothing here releases money: it only says whether a person may be asked to.
 */
export function evaluateRelease(input: ReleaseInput): ReleaseDecision {
  // An approval counts only for the exact instructions verified now. With nothing verified, none do.
  const key = input.verified === null ? null : instructionsKey(input.verified);
  const approvedBy = input.approvals.filter((a) => a.instructions === key).map((a) => a.userId);
  const checks = [
    checkInstructionsLocked(input.requested, input.verified),
    checkInstructionsUnchanged(input.requested, input.verified, input.instructionsChangedAt),
    checkRouting(input.requested),
    checkCallBack(input.callBack, input.phonesOnFile, input.instructionsChangedAt, input.enteredBy),
    checkDualApproval(input.preparedBy, approvedBy),
    checkReconciliation(input.reconciliation),
    checkCdClock(input.cdReceivedOn, input.consummationOn, input.isHoliday),
  ];
  return { canRelease: checks.every((c) => c.status === "pass"), checks };
}
