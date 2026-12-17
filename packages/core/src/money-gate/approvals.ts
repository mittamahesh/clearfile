import { parseTime } from "./instructions";
import type { CallBackRecord, GateCheck } from "./types";

const digits = (s: string): string => s.replace(/\D/g, "");
const MIN_PHONE_DIGITS = 10;

/**
 * A person recorded a call to a number that was already on the file, after the last change.
 * A number taken from the email asking for the change is not on the file, so it fails here.
 */
export function checkCallBack(
  callBack: CallBackRecord | null,
  phonesOnFile: readonly string[],
  changedAt: string | null,
): GateCheck {
  const name = "call-back-verified";
  if (callBack === null) {
    return { name, status: "held", detail: "No call-back has been recorded" };
  }
  if (callBack.verifiedBy.trim() === "") {
    return { name, status: "fail", detail: "A call-back must be recorded by a named person" };
  }
  const dialed = digits(callBack.phoneDialed);
  const known = phonesOnFile.map(digits).filter((p) => p.length >= MIN_PHONE_DIGITS);
  if (dialed.length < MIN_PHONE_DIGITS || !known.includes(dialed)) {
    return {
      name,
      status: "fail",
      detail: "The number dialled is not a phone number kept on the file",
    };
  }
  if (changedAt !== null) {
    const at = parseTime(callBack.at);
    const changed = parseTime(changedAt);
    if (at === null || changed === null) {
      return { name, status: "fail", detail: "A call-back or change time cannot be read" };
    }
    if (at < changed) {
      return { name, status: "held", detail: "The call-back was made before the latest change" };
    }
  }
  return { name, status: "pass", detail: "Call-back recorded to a number on file" };
}

const REQUIRED_APPROVERS = 2;

/** Two distinct approvers, and the person who prepared the release is neither. */
export function checkDualApproval(preparedBy: string, approvedBy: readonly string[]): GateCheck {
  const name = "dual-approval";
  if (preparedBy.trim() === "") {
    return { name, status: "fail", detail: "The person who prepared the release is not named" };
  }
  const distinct = new Set(approvedBy);
  if (distinct.has(preparedBy)) {
    return { name, status: "fail", detail: "The preparer cannot approve their own release" };
  }
  if (distinct.size < REQUIRED_APPROVERS) {
    return {
      name,
      status: "held",
      detail: `${distinct.size} of ${REQUIRED_APPROVERS} approvers have approved`,
    };
  }
  return { name, status: "pass", detail: `${distinct.size} distinct approvers, none the preparer` };
}
