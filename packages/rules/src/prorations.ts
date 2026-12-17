import { addDays, type DateError, daysBetween, type IsoDate, parseIsoDate } from "./iso-date";
import { type Cents, isCents, type MoneyError, mulCents, scaleCents, sumCents } from "./money";
import { err, ok, type Result, unwrap } from "./result";

/**
 * How days are counted and how long a year is:
 * - "actual/365": real calendar days; a year is 365 days.
 * - "30/360": US 30/360, every month is 30 days; a year is 360 days.
 */
export type DayCountBasis = "actual/365" | "30/360";

/** Who owns the day of closing. Local custom decides; there is no default. */
export type ClosingDayOwner = "buyer" | "seller";

export type ProrationError = DateError | MoneyError | "end-before-start" | "invalid-input";

/** Days from `from` (counted) up to `to` (not counted). `to` may equal `from` but not precede it. */
export function dayCount(
  from: IsoDate,
  to: IsoDate,
  basis: DayCountBasis,
): Result<number, DateError | "end-before-start"> {
  const a = parseIsoDate(from);
  if (!a.ok) return a;
  const b = parseIsoDate(to);
  if (!b.ok) return b;
  if (b.value.dayNumber < a.value.dayNumber) return err("end-before-start");
  if (basis === "actual/365") return ok(b.value.dayNumber - a.value.dayNumber);
  const startDay = Math.min(a.value.day, 30);
  const endDay = b.value.day === 31 && startDay === 30 ? 30 : b.value.day;
  return ok(
    360 * (b.value.year - a.value.year) +
      30 * (b.value.month - a.value.month) +
      (endDay - startDay),
  );
}

export function daysInYearBasis(basis: DayCountBasis): number {
  return basis === "actual/365" ? 365 : 360;
}

/** One day's share of an annual amount on the chosen basis, rounded half-up to a cent. */
export function perDiem(
  annualCents: Cents,
  basis: DayCountBasis,
): Result<Cents, MoneyError | "invalid-fraction"> {
  return scaleCents(annualCents, 1, daysInYearBasis(basis), "half-up");
}

export type Proration = {
  periodDays: number;
  sellerDays: number;
  buyerDays: number;
  /** What the seller's days of the period cost, rounded half-up to a cent. */
  sellerShareCents: Cents;
  /** The rest, so seller plus buyer always equals the total exactly. */
  buyerShareCents: Cents;
};

export type PeriodProrationInput = {
  totalCents: Cents;
  /** First day of the period the amount covers. */
  periodStart: IsoDate;
  /** Last day of the period the amount covers (inclusive). */
  periodEnd: IsoDate;
  closingDate: IsoDate;
  closingDayOwner: ClosingDayOwner;
  basis: DayCountBasis;
};

/**
 * Splits a charge that covers `periodStart..periodEnd` between seller (days
 * before closing, plus the closing day if the seller owns it) and buyer (the
 * rest). Days are counted on the chosen basis for both the seller's part and
 * the whole period, so the seller's fraction can never pass 1. This says who
 * bears the cost of their days; whether that becomes a credit or a debit
 * depends on whether the charge was already paid, which the caller decides.
 */
export function prorateByPeriod(input: PeriodProrationInput): Result<Proration, ProrationError> {
  const { totalCents, periodStart, periodEnd, closingDate, closingDayOwner, basis } = input;
  if (!isCents(totalCents) || totalCents < 0) return err("invalid-input");
  const afterEnd = addDays(periodEnd, 1);
  if (!afterEnd.ok) return afterEnd;
  const span = daysBetween(periodStart, periodEnd);
  if (!span.ok) return span;
  if (span.value < 0) return err("end-before-start");
  const closing = daysBetween(periodStart, closingDate);
  if (!closing.ok) return closing;
  if (closing.value < 0 || closing.value > span.value) return err("invalid-input");

  // Every date below was validated above and closing is inside the period, so none of these can fail.
  const sellerEnd = closingDayOwner === "seller" ? unwrap(addDays(closingDate, 1)) : closingDate;
  const periodDays = unwrap(dayCount(periodStart, afterEnd.value, basis));
  if (periodDays <= 0) return err("invalid-input");
  const sellerDays = Math.min(unwrap(dayCount(periodStart, sellerEnd, basis)), periodDays);

  // The seller's days never exceed the period's, so the share is between 0 and the total.
  const sellerShare = unwrap(scaleCents(totalCents, sellerDays, periodDays, "half-up"));
  return ok({
    periodDays,
    sellerDays,
    buyerDays: periodDays - sellerDays,
    sellerShareCents: sellerShare,
    buyerShareCents: totalCents - sellerShare,
  });
}

/** Annual property tax for calendar `taxYear` (January 1 to December 31). */
export function prorateAnnualPropertyTax(input: {
  annualTaxCents: Cents;
  taxYear: number;
  closingDate: IsoDate;
  closingDayOwner: ClosingDayOwner;
  basis: DayCountBasis;
}): Result<Proration, ProrationError> {
  const year = String(input.taxYear).padStart(4, "0");
  return prorateByPeriod({
    totalCents: input.annualTaxCents,
    periodStart: `${year}-01-01`,
    periodEnd: `${year}-12-31`,
    closingDate: input.closingDate,
    closingDayOwner: input.closingDayOwner,
    basis: input.basis,
  });
}

/** HOA dues for one billing period (for example one month), split by real calendar days. */
export function prorateHoaDues(input: {
  duesCents: Cents;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  closingDate: IsoDate;
  closingDayOwner: ClosingDayOwner;
}): Result<Proration, ProrationError> {
  return prorateByPeriod({
    totalCents: input.duesCents,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    closingDate: input.closingDate,
    closingDayOwner: input.closingDayOwner,
    basis: "actual/365",
  });
}

export type PayoffInput = {
  principalCents: Cents;
  accruedInterestCents: Cents;
  feesCents: Cents;
  /** Interest added for each day past the good-through date. */
  perDiemCents: Cents;
  /** Last day the quoted payoff is good through. */
  goodThrough: IsoDate;
  closingDate: IsoDate;
};

export type PayoffTotal = {
  /** Principal + accrued interest + fees + per diem for every day past good-through. */
  totalCents: Cents;
  /** Days between the good-through date and closing; 0 when closing is on or before it. */
  extraDays: number;
  extraInterestCents: Cents;
  /** True when closing is after the good-through date, so the lender's figure has expired. */
  stale: boolean;
};

/**
 * Payoff to wire at closing: the lender's quoted amount plus one per diem for
 * each day closing falls after the good-through date.
 */
export function payoffTotal(input: PayoffInput): Result<PayoffTotal, ProrationError> {
  const amounts = [
    input.principalCents,
    input.accruedInterestCents,
    input.feesCents,
    input.perDiemCents,
  ];
  if (!amounts.every((a) => isCents(a) && a >= 0)) return err("invalid-input");
  const days = daysBetween(input.goodThrough, input.closingDate);
  if (!days.ok) return days;
  const extraDays = Math.max(0, days.value);
  const extra = mulCents(input.perDiemCents, extraDays);
  if (!extra.ok) return extra;
  const total = sumCents([
    input.principalCents,
    input.accruedInterestCents,
    input.feesCents,
    extra.value,
  ]);
  if (!total.ok) return total;
  return ok({
    totalCents: total.value,
    extraDays,
    extraInterestCents: extra.value,
    stale: days.value > 0,
  });
}

/** True when closing is after the payoff's good-through date, so the quote has expired. */
export function isPayoffStale(
  goodThrough: IsoDate,
  closingDate: IsoDate,
): Result<boolean, DateError> {
  const days = daysBetween(goodThrough, closingDate);
  return days.ok ? ok(days.value > 0) : days;
}
