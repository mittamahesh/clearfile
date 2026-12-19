import { DEMO_NOW } from "@clearfile/workflows";
import { isLiveMode } from "./live-mode";
import { parseTimezone } from "./timezone-cookie";

type Env = Readonly<Record<string, string | undefined>>;

/** The zone used when the viewer's is not known and OFFICE_TIMEZONE is not set or is not real. */
export const DEFAULT_OFFICE_TIMEZONE = "America/Chicago";

/**
 * The zone "now" is read in. In order: the viewer's own zone (from their cookie), the office's
 * OFFICE_TIMEZONE, then the default. A bad value is skipped and never throws.
 */
export function officeTimezone(env: Env = process.env, viewerZone?: string | null): string {
  return parseTimezone(viewerZone) ?? parseTimezone(env.OFFICE_TIMEZONE) ?? DEFAULT_OFFICE_TIMEZONE;
}

/**
 * The wall clock in `timeZone` at `instant`, in the same shape as DEMO_NOW
 * ("2026-12-17T09:00:00.000Z"). The date and time are what a clock on the wall reads; the
 * trailing "Z" is only the shape the app passes around, because every reader takes the date and time
 * as written and ignores any zone (see parseLocal).
 */
export function wallClockIn(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const at = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${at("year")}-${at("month")}-${at("day")}T${at("hour")}:${at("minute")}:${at("second")}.000Z`;
}

/**
 * "Now" for every screen. Demo: the fixed demo moment, so screens and tests never depend on the
 * real clock. Live: the real time on the viewer's wall clock (see {@link officeTimezone}). The
 * clock is injectable for tests.
 */
export function officeNow(
  env: Env = process.env,
  clock: () => Date = () => new Date(),
  viewerZone?: string | null,
): string {
  return isLiveMode(env) ? wallClockIn(clock(), officeTimezone(env, viewerZone)) : DEMO_NOW;
}

/**
 * A saved moment as the wall clock in `zone`. The audit trail and saved records keep real instants
 * (UTC), but every screen reads dates and times as they stand on a wall clock, so a stamp such as
 * "Today 6:03 pm" must be turned into the viewer's clock first. Anything that is not a full
 * date-and-time (a plain date, text, nothing) is returned as it was.
 */
export function instantOnWallClock(at: string, zone: string): string {
  if (!at.includes("T")) return at;
  const instant = new Date(at);
  return Number.isNaN(instant.getTime()) ? at : wallClockIn(instant, zone);
}

/**
 * A saved moment as the viewer sees it. Demo moments are already wall-clock times (the fixed demo
 * morning), so they pass through. Live moments are real instants, read on the viewer's clock.
 */
export function viewerWallTime(
  at: string,
  env: Env = process.env,
  viewerZone?: string | null,
): string {
  return isLiveMode(env) ? instantOnWallClock(at, officeTimezone(env, viewerZone)) : at;
}
