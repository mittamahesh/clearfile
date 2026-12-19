const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/**
 * The closing date of a file nobody has settled yet. It is a placeholder, never a real day: no
 * message, due date or ranking may be built from it. Ask `isUnknownClosing`, never compare to it.
 */
export const UNKNOWN_CLOSING_DATE = "2099-12-31";

/** True when a file's closing date has not been settled yet. */
export function isUnknownClosing(date: string): boolean {
  return date === UNKNOWN_CLOSING_DATE;
}

/** True only for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Adds whole days to a YYYY-MM-DD date. Throws on an invalid date: never guess. */
export function addDays(date: string, days: number): string {
  if (!isIsoDate(date)) throw new RangeError(`Not a calendar date: ${date}`);
  const ms = Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD date. */
export function dayOfWeek(date: string): number {
  if (!isIsoDate(date)) throw new RangeError(`Not a calendar date: ${date}`);
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

/** The YYYY-MM-DD part of a timestamp or date. */
export function dateOf(value: string): string {
  return value.slice(0, 10);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). Both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  if (!isIsoDate(from) || !isIsoDate(to))
    throw new RangeError(`Not calendar dates: ${from}, ${to}`);
  return Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS,
  );
}
