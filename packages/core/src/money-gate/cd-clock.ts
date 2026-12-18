import { addDays, dayOfWeek, isIsoDate } from "../dates";
import type { GateCheck } from "./types";

const WAIT_BUSINESS_DAYS = 3;
const SEARCH_LIMIT_DAYS = 60;

/**
 * The earliest consummation date: three business days after the Closing Disclosure was
 * received. Saturdays count; Sundays and holidays do not.
 */
export function earliestConsummation(
  cdReceivedOn: string,
  isHoliday: (isoDate: string) => boolean,
): string {
  let date = cdReceivedOn;
  let counted = 0;
  for (let i = 0; i < SEARCH_LIMIT_DAYS; i += 1) {
    date = addDays(date, 1);
    if (dayOfWeek(date) !== 0 && !isHoliday(date)) counted += 1;
    if (counted === WAIT_BUSINESS_DAYS) return date;
  }
  throw new RangeError("No business days found: the holiday rule looks wrong");
}

export function checkCdClock(
  cdReceivedOn: string | null,
  consummationOn: string | null,
  isHoliday: (isoDate: string) => boolean,
): GateCheck {
  const name = "cd-clock";
  if (cdReceivedOn === null || consummationOn === null) {
    return { name, status: "held", detail: "The CD receipt or closing date is unknown" };
  }
  if (!isIsoDate(cdReceivedOn) || !isIsoDate(consummationOn)) {
    return { name, status: "fail", detail: "The CD receipt or closing date is not a real date" };
  }
  let earliest: string;
  try {
    earliest = earliestConsummation(cdReceivedOn, isHoliday);
  } catch {
    // A date the rules cannot compute (for example past the supported holiday years) must
    // fail the check, never throw out of the gate.
    return { name, status: "fail", detail: "The 3-day clock cannot be computed for these dates" };
  }
  if (consummationOn < earliest) {
    return {
      name,
      status: "fail",
      detail: `The 3-day clock is not met: earliest closing is ${earliest}`,
    };
  }
  return {
    name,
    status: "pass",
    detail: `Closing on ${consummationOn} is on or after ${earliest}`,
  };
}
