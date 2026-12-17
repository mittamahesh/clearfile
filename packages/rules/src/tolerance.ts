import { type Cents, isCents, percentOf } from "./money";
import { err, ok, type Result, unwrap } from "./result";

/**
 * TRID tolerance buckets (Regulation Z, 12 CFR 1026.19(e)(3)):
 * - "zero": no increase allowed (lender and originator charges, transfer
 *   taxes, fees paid to affiliates, fees for services the lender picked and
 *   the borrower could not shop for).
 * - "ten-percent": the bucket total may rise by up to 10% (recording fees and
 *   third-party services the borrower could shop for but took from the
 *   lender's list).
 * - "unlimited": no limit (prepaids, escrow deposits, services the borrower
 *   chose from outside the lender's list).
 */
export type ToleranceBucket = "zero" | "ten-percent" | "unlimited";

export type FeeLine = {
  id: string;
  label: string;
  bucket: ToleranceBucket;
  /** The amount on the Loan Estimate, in cents. Use 0 for a fee that was not on it. */
  estimatedCents: Cents;
  /** The amount on the Closing Disclosure, in cents. */
  finalCents: Cents;
};

export type ZeroToleranceIncrease = { id: string; label: string; increaseCents: Cents };

export type BucketTotals = { estimatedCents: Cents; finalCents: Cents };

export type ToleranceReport = {
  zero: BucketTotals & {
    /** Lines that went up; each increase is owed in full and cannot be offset by another line going down. */
    increases: ZeroToleranceIncrease[];
    overLimit: boolean;
    cureCents: Cents;
  };
  tenPercent: BucketTotals & {
    /** Estimated total plus 10%, rounded down to a whole cent (see `evaluateTolerance`). */
    limitCents: Cents;
    overLimit: boolean;
    cureCents: Cents;
  };
  unlimited: BucketTotals;
  /** True if any bucket is over its limit. */
  overLimit: boolean;
  /** Exact amount the lender owes the borrower to cure; never negative. */
  totalCureCents: Cents;
};

export type ToleranceError =
  "invalid-line-id" | "duplicate-line-id" | "invalid-bucket" | "invalid-amount" | "out-of-range";

const BUCKETS: readonly ToleranceBucket[] = ["zero", "ten-percent", "unlimited"];
const TEN_PERCENT_BASIS_POINTS = 11_000;
/** Keeps every sum, and estimate x 1.10, inside the safe-integer range ($40 trillion in cents). */
const MAX_TOTAL_CENTS = 4_000_000_000_000_000;

function validate(lines: readonly FeeLine[]): ToleranceError | null {
  const seen = new Set<string>();
  let grand = 0;
  for (const line of lines) {
    if (typeof line.id !== "string" || line.id === "") return "invalid-line-id";
    if (seen.has(line.id)) return "duplicate-line-id";
    seen.add(line.id);
    if (!BUCKETS.includes(line.bucket)) return "invalid-bucket";
    const amountsOk =
      isCents(line.estimatedCents) &&
      isCents(line.finalCents) &&
      line.estimatedCents >= 0 &&
      line.finalCents >= 0;
    if (!amountsOk) return "invalid-amount";
    grand += line.estimatedCents + line.finalCents;
    if (grand > MAX_TOTAL_CENTS) return "out-of-range";
  }
  return null;
}

function totals(lines: readonly FeeLine[]): BucketTotals {
  return {
    estimatedCents: lines.reduce((sum, l) => sum + l.estimatedCents, 0),
    finalCents: lines.reduce((sum, l) => sum + l.finalCents, 0),
  };
}

/**
 * Compares Loan Estimate fee lines to Closing Disclosure fee lines and says
 * exactly what the lender must refund (cure).
 *
 * Zero tolerance: every line is judged alone; the cure is the sum of each
 * line's increase. A decrease on one line never offsets an increase on another.
 *
 * Ten percent: the limit is the bucket's estimated total times 1.10. When that
 * is not a whole number of cents we round the LIMIT DOWN, which rounds the
 * cure UP to the next cent. That choice always favours the borrower and never
 * leaves a fractional cent uncured. The cure is the final total minus the
 * limit when positive, else zero.
 *
 * Unlimited: totals only; never a cure.
 */
export function evaluateTolerance(
  lines: readonly FeeLine[],
): Result<ToleranceReport, ToleranceError> {
  const problem = validate(lines);
  if (problem) return err(problem);

  const inBucket = (bucket: ToleranceBucket) => lines.filter((l) => l.bucket === bucket);
  const zeroLines = inBucket("zero");
  const zero = totals(zeroLines);
  const ten = totals(inBucket("ten-percent"));

  const increases = zeroLines
    .filter((l) => l.finalCents > l.estimatedCents)
    .map((l) => ({ id: l.id, label: l.label, increaseCents: l.finalCents - l.estimatedCents }));
  const zeroCure = increases.reduce((sum, i) => sum + i.increaseCents, 0);
  const limit = unwrap(percentOf(ten.estimatedCents, TEN_PERCENT_BASIS_POINTS, "floor"));
  const tenCure = Math.max(0, ten.finalCents - limit);
  const totalCure = zeroCure + tenCure;

  return ok({
    zero: { ...zero, increases, overLimit: zeroCure > 0, cureCents: zeroCure },
    tenPercent: { ...ten, limitCents: limit, overLimit: tenCure > 0, cureCents: tenCure },
    unlimited: totals(inBucket("unlimited")),
    overLimit: totalCure > 0,
    totalCureCents: totalCure,
  });
}
