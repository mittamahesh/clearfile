import { describe, expect, it } from "vitest";
import {
  addDays,
  dateOf,
  dayOfWeek,
  daysBetween,
  isIsoDate,
  isUnknownClosing,
  UNKNOWN_CLOSING_DATE,
} from "./dates";

describe("dates", () => {
  it("validates calendar dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
    expect(isIsoDate("not a date")).toBe(false);
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-03-02", -3)).toBe("2026-02-27");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("finds the weekday", () => {
    expect(dayOfWeek("2026-03-01")).toBe(0);
    expect(dayOfWeek("2026-03-02")).toBe(1);
  });

  it("refuses invalid dates", () => {
    expect(() => addDays("2026-13-01", 1)).toThrow(RangeError);
    expect(() => dayOfWeek("nope")).toThrow(RangeError);
  });

  it("counts days between dates", () => {
    expect(daysBetween("2026-03-02", "2026-03-05")).toBe(3);
    expect(daysBetween("2026-03-05", "2026-03-02")).toBe(-3);
    expect(() => daysBetween("2026-03-02", "x")).toThrow(RangeError);
  });

  it("takes the date part of a timestamp", () => {
    expect(dateOf("2026-03-02T09:00:00.000Z")).toBe("2026-03-02");
  });
});

describe("the unknown closing date", () => {
  it("is one placeholder, and only that placeholder counts as unknown", () => {
    expect(isUnknownClosing(UNKNOWN_CLOSING_DATE)).toBe(true);
    expect(isUnknownClosing("2026-12-22")).toBe(false);
    expect(isUnknownClosing("")).toBe(false);
  });

  it("is a real calendar day, so a careless date sum would not throw", () => {
    expect(isIsoDate(UNKNOWN_CLOSING_DATE)).toBe(true);
  });
});
