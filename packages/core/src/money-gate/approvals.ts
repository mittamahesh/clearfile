import { parseTime } from "./instructions";
import type { CallBackRecord, GateCheck } from "./types";

const digits = (s: string): string => s.replace(/\D/g, "");
const MIN_PHONE_DIGITS = 10;

/**
 * True when the number dialled is one kept on the file, compared by its digits only (spaces, dashes
 * and brackets do not matter). A number too short to be a phone number never matches, on either
 * side. The gate and the audit trail both use this one function, so they cannot disagree.
 */
export function phoneIsOnFile(dialed: string, phonesOnFile: readonly string[]): boolean {
  const wanted = digits(dialed);
  const known = phonesOnFile.map(digits).filter((p) => p.length >= MIN_PHONE_DIGITS);
  return wanted.length >= MIN_PHONE_DIGITS && known.includes(wanted);
}

/**
 * Separation of duties: whoever typed in the phone number on file or the payment instructions cannot
 * be the one who vouches for them by phone. An entry nobody is recorded for cannot be shown to be
 * someone else's, so it is a problem too. Null when the person making the call is someone else.
 */
export function separationProblem(
  caller: string,
  enteredBy: readonly (string | null)[],
): string | null {
  if (enteredBy.includes(null)) {
    return "Nobody is recorded as having entered the phone number on file or the payment instructions, so no one can be shown to be a different person. Ask a manager to enter them again";
  }
  if (enteredBy.includes(caller)) {
    return "You entered the phone number on file or the payment instructions, so another person has to make the call-back";
  }
  return null;
}

/**
 * A person recorded a call to a number that was already on the file, after the last change.
 * A number taken from the email asking for the change is not on the file, so it fails here.
 * `enteredBy` is everyone who typed in the number on file or the payment instructions (null for an
 * entry nobody is recorded for); none of them may be the person who made the call.
 */
export function checkCallBack(
  callBack: CallBackRecord | null,
  phonesOnFile: readonly string[],
  changedAt: string | null,
  enteredBy: readonly (string | null)[],
): GateCheck {
  const name = "call-back-verified";
  if (callBack === null) {
    return { name, status: "held", detail: "No call-back has been recorded" };
  }
  if (callBack.verifiedBy.trim() === "") {
    return { name, status: "fail", detail: "A call-back must be recorded by a named person" };
  }
  const apart = separationProblem(callBack.verifiedBy, enteredBy);
  if (apart !== null) return { name, status: "fail", detail: apart };
  if (!phoneIsOnFile(callBack.phoneDialed, phonesOnFile)) {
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
