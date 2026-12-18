import { addDays, dayOfWeek } from "@clearfile/core";
import { isFederalHoliday } from "@clearfile/rules";
import type { ClockView } from "@clearfile/workflows";
import { daysBetween, formatDayDate } from "./format";

export type ClockDayKind = "received" | "counted" | "skipped" | "after";

export type ClockDay = {
  iso: string;
  weekday: string;
  dayLabel: string;
  kind: ClockDayKind;
  /** 1, 2 or 3 for a day that counts. */
  count: number | null;
  /** The short words under the day: "Day 1", "Sunday", "Earliest closing". */
  caption: string;
  isEarliest: boolean;
  isClosing: boolean;
};

export type ClockModel = {
  status: ClockView["status"];
  tone: "clear" | "held" | "waiting";
  chip: string;
  /** One sentence, in the words a closer would use. */
  summary: string;
  received: string | null;
  earliest: string | null;
  closing: string;
  /** Whole days between the earliest date and the planned closing. Negative means too early. */
  roomDays: number | null;
  days: ClockDay[];
  note: string;
};

/** The same rule the money gate uses: an unsupported year counts as a holiday, so it fails closed. */
function isHoliday(date: string): boolean {
  const result = isFederalHoliday(date);
  return !result.ok || result.value;
}

const WAIT_DAYS = 3;
const MAX_DAYS = 14;

function day(iso: string, patch: Partial<ClockDay>): ClockDay {
  const [weekday = "", dayLabel = ""] = formatDayDate(iso).split(", ");
  return {
    iso,
    weekday,
    dayLabel,
    kind: "counted",
    count: null,
    caption: "",
    isEarliest: false,
    isClosing: false,
    ...patch,
  };
}

/**
 * Walks forward from the day the borrower received the Closing Disclosure. Sundays and holidays
 * are shown but not counted; the third day that counts is the earliest closing date.
 */
export function clockDays(receivedOn: string, closingOn: string): ClockDay[] {
  const days: ClockDay[] = [day(receivedOn, { kind: "received", caption: "Disclosure received" })];
  let counted = 0;
  let earliest: string | null = null;
  for (let i = 1; i <= MAX_DAYS; i += 1) {
    const iso = addDays(receivedOn, i);
    if (earliest !== null && iso > closingOn) break;
    const sunday = dayOfWeek(iso) === 0;
    if (sunday || isHoliday(iso)) {
      days.push(
        day(iso, {
          kind: "skipped",
          caption: sunday ? "Sunday, not counted" : "Holiday, not counted",
        }),
      );
    } else if (earliest === null) {
      counted += 1;
      const last = counted === WAIT_DAYS;
      if (last) earliest = iso;
      days.push(
        day(iso, {
          kind: "counted",
          count: counted,
          caption: last ? "Day 3, earliest closing" : `Day ${counted}`,
          isEarliest: last,
        }),
      );
    } else {
      days.push(day(iso, { kind: "after", caption: "Open for closing" }));
    }
  }
  return days.map((d) => (d.iso === closingOn ? { ...d, isClosing: true } : d));
}

const NOTE =
  "Counts every day except Sundays and federal holidays. A credit only lowers a charge, so it never restarts the clock. A new loan product or a higher APR would.";

export function buildClockModel(view: ClockView): ClockModel {
  const closing = formatDayDate(view.closingDate);
  if (view.cdReceivedOn === null || view.earliestClosingDate === null) {
    return {
      status: view.status,
      tone: "waiting",
      chip: "Not started",
      summary: view.reason,
      received: view.cdReceivedOn === null ? null : formatDayDate(view.cdReceivedOn),
      earliest: null,
      closing,
      roomDays: null,
      days: [],
      note: NOTE,
    };
  }
  const roomDays = daysBetween(view.earliestClosingDate, view.closingDate);
  const ready = view.status === "ready";
  return {
    status: view.status,
    tone: ready ? "clear" : "held",
    chip: ready ? "On time" : "Too early",
    summary: view.reason,
    received: formatDayDate(view.cdReceivedOn),
    earliest: formatDayDate(view.earliestClosingDate),
    closing,
    roomDays,
    days: clockDays(view.cdReceivedOn, view.closingDate),
    note: NOTE,
  };
}

/** "1 day of room", "closes on the earliest day", "2 days too early". */
export function roomLabel(roomDays: number | null): string {
  if (roomDays === null) return "Clock has not started";
  if (roomDays === 0) return "Closes on the earliest day";
  const n = Math.abs(roomDays);
  const unit = n === 1 ? "day" : "days";
  return roomDays > 0 ? `${n} ${unit} of room` : `${n} ${unit} too early`;
}
