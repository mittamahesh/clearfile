import { isFederalHoliday } from "./federal-holidays";
import { addDays, type DateError, type IsoDate, weekdayOf } from "./iso-date";
import { err, ok, type Result, unwrap } from "./result";

export type BusinessDayError = DateError | "year-not-supported" | "too-many-days";

/** The Closing Disclosure must be received this many business days before consummation. */
export const CD_WAITING_BUSINESS_DAYS = 3;

const MAX_STEP = 10_000;
const SUNDAY = 0;

/**
 * TRID "business day" (Regulation Z, 12 CFR 1026.2(a)(6), used for the
 * three-day Closing Disclosure wait): every calendar day except Sundays and
 * federal holidays. Saturdays count.
 *
 * Choice made here: a holiday is treated as closed on BOTH its statutory date
 * and its OPM observed date (a July 4 on Saturday also closes Friday July 3).
 * That can only push a computed closing date later, never earlier, so the
 * waiting period is never cut short.
 */
export function isBusinessDay(date: IsoDate): Result<boolean, BusinessDayError> {
  const weekday = weekdayOf(date);
  if (!weekday.ok) return weekday;
  if (weekday.value === SUNDAY) return ok(false);
  const holiday = isFederalHoliday(date);
  if (!holiday.ok) return holiday;
  return ok(!holiday.value);
}

/**
 * Moves `count` business days forward (or backward if negative) from `date`.
 * The start date itself is not counted and may be any day. With a non-zero
 * count the answer is always a business day; with zero it is `date` unchanged.
 */
export function addBusinessDays(date: IsoDate, count: number): Result<IsoDate, BusinessDayError> {
  if (!Number.isSafeInteger(count)) return err("invalid-date");
  if (Math.abs(count) > MAX_STEP) return err("too-many-days");
  const start = isBusinessDay(date);
  if (!start.ok) return start;
  const step = count < 0 ? -1 : 1;
  let remaining = Math.abs(count);
  let cursor = date;
  while (remaining > 0) {
    // The cursor is inside the supported years, so one day either way is a valid date.
    const next = unwrap(addDays(cursor, step));
    const open = isBusinessDay(next);
    if (!open.ok) return open;
    if (open.value) remaining -= 1;
    cursor = next;
  }
  return ok(cursor);
}

/**
 * The earliest day the loan can be consummated when the borrower received the
 * Closing Disclosure on `cdReceivedOn`: three business days later.
 */
export function earliestClosingDate(cdReceivedOn: IsoDate): Result<IsoDate, BusinessDayError> {
  return addBusinessDays(cdReceivedOn, CD_WAITING_BUSINESS_DAYS);
}

/**
 * If the Closing Disclosure is mailed (or sent by any means other than direct
 * delivery or email), receipt is presumed three business days after mailing.
 */
export function cdPresumedReceipt(mailedOn: IsoDate): Result<IsoDate, BusinessDayError> {
  return addBusinessDays(mailedOn, CD_WAITING_BUSINESS_DAYS);
}

/** Earliest closing for a mailed Closing Disclosure: presumed receipt, then three more business days. */
export function earliestClosingDateFromMailing(
  mailedOn: IsoDate,
): Result<IsoDate, BusinessDayError> {
  const receipt = cdPresumedReceipt(mailedOn);
  return receipt.ok ? earliestClosingDate(receipt.value) : receipt;
}
