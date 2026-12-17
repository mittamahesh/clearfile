import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isValidIsoDate, parseIsoDate, weekdayOf } from "./iso-date";

describe("parseIsoDate", () => {
  it("parses real dates, including leap days", () => {
    expect(parseIsoDate("2026-12-21")).toMatchObject({
      ok: true,
      value: { year: 2026, month: 12, day: 21 },
    });
    expect(isValidIsoDate("2028-02-29")).toBe(true);
  });

  it("rejects impossible or loosely formatted dates", () => {
    for (const bad of [
      "2026-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-01-00",
      "2026-04-31",
      "2026-1-5",
      "20261221",
      "2026-12-21T00:00",
      " 2026-12-21",
      "",
      "1000-00-01",
    ]) {
      expect(parseIsoDate(bad)).toEqual({ ok: false, reason: "invalid-date" });
    }
  });

  it("rejects years before 1000", () => {
    expect(parseIsoDate("0999-12-31")).toEqual({ ok: false, reason: "date-out-of-range" });
  });
});

describe("weekdayOf", () => {
  it("knows the day of the week", () => {
    expect(weekdayOf("2026-12-20")).toEqual({ ok: true, value: 0 });
    expect(weekdayOf("2026-12-21")).toEqual({ ok: true, value: 1 });
    expect(weekdayOf("1999-12-31")).toEqual({ ok: true, value: 5 });
    expect(weekdayOf("nope")).toEqual({ ok: false, reason: "invalid-date" });
  });
});

describe("addDays and daysBetween", () => {
  it("moves across month, year and leap boundaries", () => {
    expect(addDays("2026-12-31", 1)).toEqual({ ok: true, value: "2027-01-01" });
    expect(addDays("2028-02-28", 1)).toEqual({ ok: true, value: "2028-02-29" });
    expect(addDays("2026-03-01", -1)).toEqual({ ok: true, value: "2026-02-28" });
    expect(addDays("2026-03-01", 0)).toEqual({ ok: true, value: "2026-03-01" });
  });

  it("refuses bad input and out-of-range results", () => {
    expect(addDays("bad", 1)).toEqual({ ok: false, reason: "invalid-date" });
    expect(addDays("2026-01-01", 1.5)).toEqual({ ok: false, reason: "invalid-date" });
    expect(addDays("9999-12-31", 1)).toEqual({ ok: false, reason: "date-out-of-range" });
    expect(addDays("1000-01-01", -1)).toEqual({ ok: false, reason: "date-out-of-range" });
  });

  it("counts days between dates", () => {
    expect(daysBetween("2026-12-21", "2026-12-22")).toEqual({ ok: true, value: 1 });
    expect(daysBetween("2026-12-22", "2026-12-21")).toEqual({ ok: true, value: -1 });
    expect(daysBetween("2026-01-01", "2027-01-01")).toEqual({ ok: true, value: 365 });
    expect(daysBetween("bad", "2026-01-01")).toEqual({ ok: false, reason: "invalid-date" });
    expect(daysBetween("2026-01-01", "bad")).toEqual({ ok: false, reason: "invalid-date" });
  });

  it("addDays and daysBetween agree", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -20_000, max: 20_000 }),
        fc.integer({ min: -5_000, max: 5_000 }),
        (base, n) => {
          const start = addDays("2000-01-01", base);
          if (!start.ok) throw new Error("unexpected failure");
          const end = addDays(start.value, n);
          expect(end.ok && daysBetween(start.value, end.value)).toEqual({ ok: true, value: n });
        },
      ),
    );
  });
});
