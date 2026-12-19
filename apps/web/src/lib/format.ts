import { isUnknownClosing } from "@clearfile/core";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const WORDS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

type DateParts = { year: number; month: number; day: number; hour: number; minute: number };

/** Read "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" without any time zone. */
export function parseLocal(value: string): DateParts {
  const [date = "", time = "00:00"] = value.split("T");
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return { year, month, day, hour, minute };
}

function dayNumber({ year, month, day }: DateParts): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function weekday(parts: DateParts): number {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

/** Whole calendar days from `from` to `to`. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(parseLocal(to)) - dayNumber(parseLocal(from));
}

/** Whole cents as dollars, for example 21240018 becomes "$212,400.18". */
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new RangeError("Money must be whole cents.");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** "Dec 22" */
export function formatShortDate(value: string): string {
  const p = parseLocal(value);
  return `${MONTHS[p.month - 1]} ${p.day}`;
}

/** "Dec 21, 2026" */
export function formatFullDate(value: string): string {
  const p = parseLocal(value);
  return `${MONTHS[p.month - 1]} ${p.day}, ${p.year}`;
}

/** "Tue, Dec 22", or "Not set yet" for a file whose closing date nobody has settled. */
export function formatDayDate(value: string): string {
  if (isUnknownClosing(value)) return "Not set yet";
  const p = parseLocal(value);
  return `${DAYS[weekday(p)]}, ${MONTHS[p.month - 1]} ${p.day}`;
}

/** "Tuesday, December 22" */
export function formatLongDate(value: string): string {
  const p = parseLocal(value);
  return `${DAYS_LONG[weekday(p)]}, ${MONTHS_LONG[p.month - 1]} ${p.day}`;
}

/** "6:12 am" */
export function formatTime(value: string): string {
  const { hour, minute } = parseLocal(value);
  const suffix = hour < 12 ? "am" : "pm";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** When something is due, in the words a person would use. */
export function dueLabel(dueAt: string | null, now: string): { text: string; urgent: boolean } {
  if (dueAt === null) return { text: "Needs you today", urgent: true };
  const days = daysBetween(now, dueAt);
  if (days < 0) return { text: "Overdue", urgent: true };
  const timed = dueAt.includes("T");
  const time = timed ? `, ${formatTime(dueAt)}` : "";
  if (days === 0) {
    return {
      text: timed && time === ", 12:00 pm" ? "Due by noon" : `Due today${time}`,
      urgent: true,
    };
  }
  if (days === 1) return { text: `Due tomorrow${time}`, urgent: false };
  return { text: `Due ${formatDayDate(dueAt)}`, urgent: false };
}

/** "Today 6:12 am" for today, otherwise "Dec 16". */
export function activityStamp(at: string, now: string): string {
  return daysBetween(now, at) === 0 ? `Today ${formatTime(at)}` : formatShortDate(at);
}

/** "Good morning" before noon, "Good afternoon" before 6 pm, otherwise "Good evening". */
export function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

export function greeting(now: string): string {
  return greetingForHour(parseLocal(now).hour);
}

/** "Five" for 5. Falls back to digits above ten. */
export function numberWord(n: number): string {
  return WORDS[n] ?? String(n);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Turns every YYYY-MM-DD in a sentence into "Dec 8". Anything else is left alone. */
export function prettyDates(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (whole) => formatShortDate(whole));
}
