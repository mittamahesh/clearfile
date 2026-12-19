import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import {
  activityStamp,
  daysBetween,
  dueLabel,
  formatCents,
  formatDayDate,
  formatFullDate,
  formatLongDate,
  formatShortDate,
  formatTime,
  greeting,
  greetingForHour,
  numberWord,
  parseLocal,
  plural,
  prettyDates,
} from "./format";

describe("formatCents", () => {
  it("formats whole cents with commas and two decimals", () => {
    expect(formatCents(21_240_018)).toBe("$212,400.18");
    expect(formatCents(190_018)).toBe("$1,900.18");
    expect(formatCents(600)).toBe("$6.00");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0.00");
  });

  it("keeps the sign on negatives", () => {
    expect(formatCents(-600)).toBe("-$6.00");
  });

  it("refuses anything that is not whole cents", () => {
    expect(() => formatCents(10.5)).toThrow(RangeError);
    expect(() => formatCents(Number.NaN)).toThrow(RangeError);
  });
});

describe("dates", () => {
  it("parses dates and datetimes without a time zone", () => {
    expect(parseLocal("2026-12-17T08:30")).toEqual({
      year: 2026,
      month: 12,
      day: 17,
      hour: 8,
      minute: 30,
    });
    expect(parseLocal("2027-01-08")).toEqual({ year: 2027, month: 1, day: 8, hour: 0, minute: 0 });
  });

  it("formats short, day and long dates", () => {
    expect(formatShortDate("2026-12-22")).toBe("Dec 22");
    expect(formatDayDate("2026-12-22")).toBe("Tue, Dec 22");
    expect(formatDayDate("2027-01-08")).toBe("Fri, Jan 8");
    // A closing date nobody has settled is shown as words, never as the placeholder day.
    expect(formatDayDate(UNKNOWN_CLOSING_DATE)).toBe("Not set yet");
    expect(formatLongDate("2026-12-22")).toBe("Tuesday, December 22");
  });

  it("formats times on a 12 hour clock", () => {
    expect(formatTime("2026-12-17T06:12")).toBe("6:12 am");
    expect(formatTime("2026-12-17T12:00")).toBe("12:00 pm");
    expect(formatTime("2026-12-17T00:05")).toBe("12:05 am");
    expect(formatTime("2026-12-17T15:00")).toBe("3:00 pm");
  });

  it("counts calendar days across month and year ends", () => {
    expect(daysBetween("2026-12-17", "2026-12-22")).toBe(5);
    expect(daysBetween("2026-12-30T23:00", "2027-01-01")).toBe(2);
    expect(daysBetween("2026-12-22", "2026-12-17")).toBe(-5);
  });
});

describe("dueLabel", () => {
  const now = "2026-12-17T08:30";

  it("says noon plainly and marks today as urgent", () => {
    expect(dueLabel("2026-12-17T12:00", now)).toEqual({ text: "Due by noon", urgent: true });
    expect(dueLabel("2026-12-17T15:00", now)).toEqual({ text: "Due today, 3:00 pm", urgent: true });
  });

  it("describes tomorrow and later days", () => {
    expect(dueLabel("2026-12-18T12:00", now)).toEqual({
      text: "Due tomorrow, 12:00 pm",
      urgent: false,
    });
    expect(dueLabel("2026-12-21T09:00", now)).toEqual({ text: "Due Mon, Dec 21", urgent: false });
  });

  it("has no due date means it needs a person today", () => {
    expect(dueLabel(null, now)).toEqual({ text: "Needs you today", urgent: true });
  });

  it("reads a date with no time as the whole day", () => {
    expect(dueLabel("2026-12-17", now)).toEqual({ text: "Due today", urgent: true });
    expect(dueLabel("2026-12-18", now)).toEqual({ text: "Due tomorrow", urgent: false });
  });

  it("flags anything past as overdue", () => {
    expect(dueLabel("2026-12-16T09:00", now)).toEqual({ text: "Overdue", urgent: true });
  });
});

describe("activityStamp", () => {
  it("uses the time for today and the date otherwise", () => {
    expect(activityStamp("2026-12-17T06:12", "2026-12-17T08:30")).toBe("Today 6:12 am");
    expect(activityStamp("2026-12-16T15:20", "2026-12-17T08:30")).toBe("Dec 16");
  });
});

describe("greeting, numberWord, plural", () => {
  it("greets by time of day", () => {
    expect(greeting("2026-12-17T08:30")).toBe("Good morning");
    expect(greeting("2026-12-17T13:00")).toBe("Good afternoon");
    expect(greeting("2026-12-17T19:00")).toBe("Good evening");
    expect(greetingForHour(0)).toBe("Good morning");
    expect(greetingForHour(11)).toBe("Good morning");
    expect(greetingForHour(12)).toBe("Good afternoon");
    expect(greetingForHour(17)).toBe("Good afternoon");
    expect(greetingForHour(18)).toBe("Good evening");
  });

  it("spells small numbers and falls back to digits", () => {
    expect(numberWord(5)).toBe("Five");
    expect(numberWord(14)).toBe("14");
  });

  it("pluralises", () => {
    expect(plural(1, "approval")).toBe("1 approval");
    expect(plural(3, "risk")).toBe("3 risks");
    expect(plural(2, "box", "boxes")).toBe("2 boxes");
  });
});

describe("formatFullDate and prettyDates", () => {
  it("writes the year out", () => {
    expect(formatFullDate("2027-01-08")).toBe("Jan 8, 2027");
  });

  it("turns dates inside a sentence into short dates and leaves the rest alone", () => {
    expect(prettyDates("Due 2026-12-08, closing 2026-12-22. Ref 12345.")).toBe(
      "Due Dec 8, closing Dec 22. Ref 12345.",
    );
  });
});
