import {
  type DateError,
  dayNumberOf,
  type IsoDate,
  isoFromDayNumber,
  parseIsoDate,
  weekdayOfDayNumber,
} from "./iso-date";
import { err, ok, type Result } from "./result";

/**
 * A US federal holiday. `date` is the day the holiday falls on by statute;
 * `observed` is the day federal offices close under OPM rules (a Saturday
 * holiday is observed the Friday before, a Sunday holiday the Monday after).
 */
export type FederalHoliday = { name: string; date: IsoDate; observed: IsoDate };

/** Years the rules are written for: Martin Luther King Jr. Day was first observed in 1986. */
export const FIRST_HOLIDAY_YEAR = 1986;
export const LAST_HOLIDAY_YEAR = 2100;

const SUNDAY = 0;
const MONDAY = 1;
const THURSDAY = 4;
const SATURDAY = 6;

function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  const first = dayNumberOf(year, month, 1);
  const offset = (weekday - weekdayOfDayNumber(first) + 7) % 7;
  return first + offset + 7 * (nth - 1);
}

function lastWeekday(year: number, month: number, weekday: number): number {
  const lastDay = dayNumberOf(year, month + 1, 1) - 1;
  return lastDay - ((weekdayOfDayNumber(lastDay) - weekday + 7) % 7);
}

function observedDayNumber(dayNumber: number): number {
  const weekday = weekdayOfDayNumber(dayNumber);
  if (weekday === SATURDAY) return dayNumber - 1;
  return weekday === SUNDAY ? dayNumber + 1 : dayNumber;
}

function iso(dayNumber: number): IsoDate {
  // Callers only pass years inside 1986..2101, which are always representable.
  return (isoFromDayNumber(dayNumber) as { value: IsoDate }).value;
}

function holiday(name: string, dayNumber: number): FederalHoliday {
  return { name, date: iso(dayNumber), observed: iso(observedDayNumber(dayNumber)) };
}

/** Holidays for any year, without the range check. */
function holidaysOf(year: number): FederalHoliday[] {
  const list: FederalHoliday[] = [
    holiday("New Year's Day", dayNumberOf(year, 1, 1)),
    holiday("Birthday of Martin Luther King, Jr.", nthWeekday(year, 1, MONDAY, 3)),
    holiday("Washington's Birthday", nthWeekday(year, 2, MONDAY, 3)),
    holiday("Memorial Day", lastWeekday(year, 5, MONDAY)),
  ];
  if (year >= 2021)
    list.push(holiday("Juneteenth National Independence Day", dayNumberOf(year, 6, 19)));
  list.push(
    holiday("Independence Day", dayNumberOf(year, 7, 4)),
    holiday("Labor Day", nthWeekday(year, 9, MONDAY, 1)),
    holiday("Columbus Day", nthWeekday(year, 10, MONDAY, 2)),
    holiday("Veterans Day", dayNumberOf(year, 11, 11)),
    holiday("Thanksgiving Day", nthWeekday(year, 11, THURSDAY, 4)),
    holiday("Christmas Day", dayNumberOf(year, 12, 25)),
  );
  return list;
}

/** The federal holidays that fall in `year`, in calendar order. */
export function federalHolidays(year: number): Result<FederalHoliday[], "year-not-supported"> {
  if (!Number.isInteger(year) || year < FIRST_HOLIDAY_YEAR || year > LAST_HOLIDAY_YEAR) {
    return err("year-not-supported");
  }
  return ok(holidaysOf(year));
}

/**
 * True if the date is a federal holiday or the day one is observed. Includes
 * the case where New Year's Day falls on a Saturday and is observed on
 * December 31 of the year before.
 */
export function isFederalHoliday(date: IsoDate): Result<boolean, DateError | "year-not-supported"> {
  const parsed = parseIsoDate(date);
  if (!parsed.ok) return parsed;
  const { year } = parsed.value;
  if (year < FIRST_HOLIDAY_YEAR || year > LAST_HOLIDAY_YEAR) return err("year-not-supported");
  const candidates = [...holidaysOf(year), ...holidaysOf(year + 1)];
  return ok(candidates.some((h) => h.date === date || h.observed === date));
}
