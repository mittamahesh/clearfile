import type { InboundEmail } from "./inbound-types";

const CHANGE_WORDS = "chang|updat|revis|new|replac|different";
const PAYMENT_NOUNS = "wire|banking|bank|payment|account|remittance";

const WIRE_CHANGE_PATTERNS: RegExp[] = [
  new RegExp(
    `\\b(${PAYMENT_NOUNS})\\s+(instructions?|details|information)\\b.{0,60}\\b(${CHANGE_WORDS})`,
    "is",
  ),
  new RegExp(
    `\\b(${CHANGE_WORDS})\\w*\\s+(${PAYMENT_NOUNS})\\s+(instructions?|details|information|account)`,
    "i",
  ),
  /\binstead of\b.{0,50}\baccount\b/is,
  /\baccount\b.{0,30}\b(has|have)\s+changed\b/is,
  /\bnew (bank|account)\b/i,
];

const PHISHING_SIGNALS: { name: string; pattern: RegExp }[] = [
  {
    name: "urgency",
    pattern:
      /\b(urgent|immediately|right away|within the hour|within \d+ (hours?|minutes?)|act now|asap|final notice)\b/i,
  },
  {
    name: "a request to click or sign in",
    pattern:
      /\b(click (here|the link)|verify your (account|identity|information)|log ?in|sign in|password|confirm your (account|details))\b/i,
  },
  {
    name: "discouraging a phone check",
    pattern: /\b(do not|don't|dont) (call|phone|contact)\b|\breply only\b|\bonly by email\b/i,
  },
  { name: "an outside link", pattern: /https?:\/\/\S+/i },
  {
    name: "a threat to cancel or freeze",
    pattern: /\b(cancell?ed|suspended|frozen|on hold|penalt\w+)\b/i,
  },
];

export type RuleFlags = { wireChange: boolean; phishing: boolean; reasons: string[] };

/** Plain-rule detectors. They run in addition to the model, and either one can raise a flag. */
export function detectFlags(email: InboundEmail): RuleFlags {
  const text = `${email.subject}\n${email.body}`;
  const reasons: string[] = [];
  const wireChange = WIRE_CHANGE_PATTERNS.some((pattern) => pattern.test(text));
  if (wireChange) reasons.push("The email talks about changed or new payment instructions.");
  const hits = PHISHING_SIGNALS.filter((signal) => signal.pattern.test(text));
  const phishing = hits.length >= 2;
  if (phishing) reasons.push(`Phishing signals: ${hits.map((hit) => hit.name).join(", ")}.`);
  return { wireChange, phishing, reasons };
}
