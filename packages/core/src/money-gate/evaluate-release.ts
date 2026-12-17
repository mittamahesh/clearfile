import { checkCallBack, checkDualApproval } from "./approvals";
import { checkCdClock } from "./cd-clock";
import { checkInstructionsLocked, checkInstructionsUnchanged, checkRouting } from "./instructions";
import { checkReconciliation } from "./reconciliation";
import type { ReleaseDecision, ReleaseInput } from "./types";

/**
 * Runs every check and reports each one. `canRelease` is true only when every check passes.
 * Nothing here releases money: it only says whether a person may be asked to.
 */
export function evaluateRelease(input: ReleaseInput): ReleaseDecision {
  const checks = [
    checkInstructionsLocked(input.requested, input.verified),
    checkInstructionsUnchanged(input.requested, input.verified, input.instructionsChangedAt),
    checkRouting(input.requested),
    checkCallBack(input.callBack, input.phonesOnFile, input.instructionsChangedAt),
    checkDualApproval(input.preparedBy, input.approvedBy),
    checkReconciliation(input.reconciliation),
    checkCdClock(input.cdReceivedOn, input.consummationOn, input.isHoliday),
  ];
  return { canRelease: checks.every((c) => c.status === "pass"), checks };
}
