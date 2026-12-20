import { POLICY_LABELS, type PolicyType } from "@clearfile/ai";
import { daysBetween, isValidIsoDate } from "@clearfile/rules";
import type { PolicyFact } from "./resale-facts";

/** A policy ending within this many days of today is called out, even when it is still in force. */
export const EXPIRING_SOON_DAYS = 30;

export type PolicyStatusCode =
  "expired" | "expires-before-closing" | "expiring-soon" | "in-force" | "unknown";

export type PolicyStatus = {
  id: string;
  type: PolicyType;
  label: string;
  code: PolicyStatusCode;
  /** One plain sentence for a person. */
  note: string;
};

export type InsuranceContext = {
  /** Today, as YYYY-MM-DD. Always passed in, never read from the clock, so a test can set it. */
  today: string;
  /** The file's closing date, or null when it has none yet. */
  closingDate: string | null;
  /** The date on the insurance certificate, or null when it was not read. */
  certificateDate: string | null;
};

const usable = (date: string | null): date is string => date !== null && isValidIsoDate(date);

/**
 * Says whether one policy is in force, using only dates that were read or entered. A policy whose
 * end date is not known is "unknown": it is never assumed to be in force. A policy is checked
 * against today, then against the closing date (or, with none, the certificate date), then
 * against the next EXPIRING_SOON_DAYS days.
 */
export function policyStatus(policy: PolicyFact, context: InsuranceContext): PolicyStatus {
  const label = POLICY_LABELS[policy.type];
  const out = (code: PolicyStatusCode, note: string): PolicyStatus => ({
    id: policy.id,
    type: policy.type,
    label,
    code,
    note,
  });
  const expiry = policy.expiry.value;
  if (!usable(expiry)) {
    return out("unknown", "The end date is not known, so this policy cannot be called in force.");
  }
  if (expiry < context.today) return out("expired", `Expired on ${expiry}.`);
  const reference = context.closingDate ?? context.certificateDate;
  if (usable(reference) && expiry < reference) {
    const name = context.closingDate === null ? "the certificate date" : "the closing date";
    return out("expires-before-closing", `Ends on ${expiry}, before ${name} (${reference}).`);
  }
  const left = daysBetween(context.today, expiry);
  if (left.ok && left.value <= EXPIRING_SOON_DAYS) {
    return out("expiring-soon", `Ends on ${expiry}, in ${left.value} day(s).`);
  }
  return out("in-force", `In force until ${expiry}.`);
}
