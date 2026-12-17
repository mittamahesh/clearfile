import { err, ok, type Result } from "./result";

/** A calendar date as `YYYY-MM-DD`. All date math is done in UTC, never in local time. */
export type IsoDate = string;

export type DateError = "invalid-date" | "date-out-of-range";

const MS_PER_DAY = 86_400_000;
const MIN_YEAR = 1000;
const MAX_YEAR = 9999;
const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a calendar date. Callers pass real year, month (1-12) and day. */
export function dayNumberOf(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** Day of week for a day number: 0 = Sunday ... 6 = Saturday. */
export function weekdayOfDayNumber(dayNumber: number): number {
  return (((dayNumber + 4) % 7) + 7) % 7;
}

/** The ISO date for a day number, or an error if it falls outside years 1000-9999. */
export function isoFromDayNumber(dayNumber: number): Result<IsoDate, "date-out-of-range"> {
  const date = new Date(dayNumber * MS_PER_DAY);
  const year = date.getUTCFullYear();
  if (!(year >= MIN_YEAR && year <= MAX_YEAR)) return err("date-out-of-range");
  return ok(date.toISOString().slice(0, 10));
}

/** Strict parse: exactly `YYYY-MM-DD`, a real calendar day, year 1000-9999. */
export function parseIsoDate(
  text: string,
): Result<{ year: number; month: number; day: number; dayNumber: number }, DateError> {
  const match = ISO_PATTERN.exec(text);
  if (!match) return err("invalid-date");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR) return err("date-out-of-range");
  const dayNumber = dayNumberOf(year, month, day);
  const back = isoFromDayNumber(dayNumber);
  if (!back.ok || back.value !== text) return err("invalid-date");
  return ok({ year, month, day, dayNumber });
}

export function isValidIsoDate(text: string): boolean {
  return parseIsoDate(text).ok;
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: IsoDate): Result<number, DateError> {
  const parsed = parseIsoDate(date);
  return parsed.ok ? ok(weekdayOfDayNumber(parsed.value.dayNumber)) : parsed;
}

/** Adds (or, if negative, subtracts) whole calendar days. */
export function addDays(date: IsoDate, days: number): Result<IsoDate, DateError> {
  const parsed = parseIsoDate(date);
  if (!parsed.ok) return parsed;
  if (!Number.isSafeInteger(days)) return err("invalid-date");
  return isoFromDayNumber(parsed.value.dayNumber + days);
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): Result<number, DateError> {
  const a = parseIsoDate(from);
  if (!a.ok) return a;
  const b = parseIsoDate(to);
  if (!b.ok) return b;
  return ok(b.value.dayNumber - a.value.dayNumber);
}
