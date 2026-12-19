import { isUnknownClosing } from "@clearfile/core";
import {
  checkRoutingNumber,
  daysBetween,
  isPayoffStale,
  parseMoney,
  scaleCents,
} from "@clearfile/rules";
import { money, shortDate } from "./format";
import type { DocumentReading, FileFacts, ReviewFlag } from "./state";

/** A payoff more than this far from the estimate goes to a person. */
export const PAYOFF_VARIANCE_LIMIT_CENTS = 50_000;
/** A per diem more than this far from balance x rate / 365 goes to a person. */
export const PER_DIEM_TOLERANCE_CENTS = 100;

export type FlagDraft = Pick<ReviewFlag, "code" | "severity" | "owner" | "reason">;

/** The accepted value of a field, or null. A needs-human or unknown value is never used. */
export function acceptedValue(reading: DocumentReading, field: string): string | null {
  const read = reading.fields[field]?.value;
  return read?.status === "accepted" && typeof read.value === "string" ? read.value : null;
}

export function acceptedCents(reading: DocumentReading, field: string): number | null {
  const text = acceptedValue(reading, field);
  const parsed = text === null ? null : parseMoney(text);
  return parsed?.ok ? parsed.value : null;
}

function payoffFlags(
  reading: DocumentReading,
  facts: FileFacts | undefined,
  closingDate: string,
): FlagDraft[] {
  const flags: FlagDraft[] = [];
  const payoff = acceptedCents(reading, "payoff_amount");
  const estimate = facts?.payoffEstimateCents ?? null;
  if (payoff !== null && estimate !== null) {
    const gap = payoff - estimate;
    if (Math.abs(gap) > PAYOFF_VARIANCE_LIMIT_CENTS) {
      flags.push({
        code: "payoff-variance",
        severity: "high",
        owner: "processor",
        reason: `Payoff ${money(payoff)} is ${money(Math.abs(gap))} ${gap > 0 ? "above" : "below"} the ${money(estimate)} estimate. Confirm it with the lender.`,
      });
    }
  }
  const perDiem = acceptedCents(reading, "per_diem");
  if (
    perDiem !== null &&
    facts?.loanPrincipalCents != null &&
    facts.rateThousandthsPercent != null
  ) {
    const expected = scaleCents(
      facts.loanPrincipalCents,
      facts.rateThousandthsPercent,
      100_000 * 365,
      "half-up",
    );
    if (expected.ok && Math.abs(expected.value - perDiem) > PER_DIEM_TOLERANCE_CENTS) {
      flags.push({
        code: "per-diem-mismatch",
        severity: "high",
        owner: "processor",
        reason: `Per diem ${money(perDiem)} does not match ${money(expected.value)} worked out from the loan balance and rate. Ask the lender.`,
      });
    }
  }
  const goodThrough = acceptedValue(reading, "good_through_date");
  // With no closing date there is nothing to compare the payoff with: never against the stand-in.
  const stale =
    goodThrough === null || isUnknownClosing(closingDate)
      ? null
      : isPayoffStale(goodThrough, closingDate);
  if (goodThrough !== null && stale?.ok && stale.value) {
    const days = daysBetween(goodThrough, closingDate);
    const late = days.ok ? days.value : 0;
    flags.push({
      code: "payoff-expires",
      severity: "medium",
      owner: "processor",
      reason: `Payoff is good through ${shortDate(goodThrough)}, ${late} day${late === 1 ? "" : "s"} before closing on ${shortDate(closingDate)}. Interest keeps accruing: ask for an updated letter or confirm the per diem.`,
    });
  }
  return flags;
}

function routingFlags(reading: DocumentReading): FlagDraft[] {
  const routing = acceptedValue(reading, "routing_number");
  if (routing === null || checkRoutingNumber(routing).valid) return [];
  return [
    {
      code: "routing-invalid",
      severity: "high",
      owner: "closer",
      reason:
        "The routing number fails its check digit. It was not changed; call the lender for the right one.",
    },
  ];
}

/** Checks that need a number from the order, not just the document. Pure; they only report. */
export function reviewFlagsFor(
  reading: DocumentReading,
  facts: FileFacts | undefined,
  closingDate: string,
): FlagDraft[] {
  if (reading.aiKind === "payoff-letter") {
    return [...payoffFlags(reading, facts, closingDate), ...routingFlags(reading)];
  }
  if (reading.aiKind === "wire-instructions") return routingFlags(reading);
  const date = acceptedValue(reading, "closing_date");
  // A file with no closing date yet takes the contract's date (contract-sync), so nothing differs.
  if (
    reading.aiKind === "purchase-contract" &&
    date !== null &&
    date !== closingDate &&
    !isUnknownClosing(closingDate)
  ) {
    return [
      {
        code: "closing-date-differs",
        severity: "medium",
        owner: "processor",
        reason: `The contract says ${shortDate(date)} but the file says ${shortDate(closingDate)}. Confirm the date.`,
      },
    ];
  }
  return [];
}
