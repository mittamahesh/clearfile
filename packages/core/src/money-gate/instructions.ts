import { checkRoutingNumber } from "@clearfile/rules";
import type { GateCheck, PaymentInstructions, VerifiedInstructions } from "./types";

const squash = (s: string): string => s.replace(/\s+/g, "");
const normalName = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Shows only the last four digits, never the whole number. */
export function lastFour(account: string): string {
  return account.replace(/\D/g, "").slice(-4);
}

/**
 * A fixed description of verified instructions, kept with each approval. It changes whenever the
 * payee, the routing number, the account or the moment they were verified changes, so an approval
 * is only ever for the instructions a person had in front of them. Nothing here is a secret: the
 * account is whatever the verified record holds, so it is never shown.
 */
export function instructionsKey(verified: VerifiedInstructions): string {
  return JSON.stringify([
    normalName(verified.payeeName),
    squash(verified.routingNumber),
    squash(verified.accountNumber),
    verified.verifiedAt,
  ]);
}

/** Which locked fields differ from the verified record. Exact match only; nothing is repaired. */
export function differences(a: PaymentInstructions, b: PaymentInstructions): string[] {
  const out: string[] = [];
  if (normalName(a.payeeName) !== normalName(b.payeeName)) out.push("payee name");
  if (squash(a.routingNumber) !== squash(b.routingNumber)) out.push("routing number");
  if (squash(a.accountNumber) !== squash(b.accountNumber)) {
    out.push(
      `account ending ${lastFour(a.accountNumber)} differs from verified account ending ${lastFour(b.accountNumber)}`,
    );
  }
  return out;
}

export function parseTime(value: string): number | null {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** The payee name and account fields must equal the verified instructions on file. */
export function checkInstructionsLocked(
  requested: PaymentInstructions,
  verified: VerifiedInstructions | null,
): GateCheck {
  const name = "instructions-locked";
  if (verified === null) {
    return { name, status: "held", detail: "No verified instructions are on file for this payee" };
  }
  const diffs = differences(requested, verified);
  if (diffs.length > 0) {
    return {
      name,
      status: "held",
      detail: `Differs from verified instructions: ${diffs.join("; ")}`,
    };
  }
  return {
    name,
    status: "pass",
    detail: "Payee, routing and account match the verified instructions",
  };
}

/** Changed instructions are always held until a person verifies them by phone. */
export function checkInstructionsUnchanged(
  requested: PaymentInstructions,
  verified: VerifiedInstructions | null,
  changedAt: string | null,
): GateCheck {
  const name = "instructions-unchanged";
  if (verified === null) {
    return { name, status: "held", detail: "Instructions have never been verified" };
  }
  if (differences(requested, verified).length > 0) {
    return { name, status: "held", detail: "Instructions changed since they were last verified" };
  }
  if (changedAt !== null) {
    const changed = parseTime(changedAt);
    const verifiedMs = parseTime(verified.verifiedAt);
    if (changed === null || verifiedMs === null) {
      return { name, status: "fail", detail: "A change or verification time cannot be read" };
    }
    if (changed > verifiedMs) {
      return { name, status: "held", detail: "Instructions changed after the last verification" };
    }
  }
  return { name, status: "pass", detail: "No change since the last verification" };
}

/** A bad routing number is reported, never repaired or completed. */
export function checkRouting(requested: PaymentInstructions): GateCheck {
  const name = "routing-number-valid";
  const result = checkRoutingNumber(requested.routingNumber);
  if (result.valid) return { name, status: "pass", detail: "Routing number check digit is valid" };
  const why = result.reason === "not-nine-digits" ? "is not nine digits" : "fails the check digit";
  return { name, status: "fail", detail: `Routing number ${why}; it was not changed` };
}
