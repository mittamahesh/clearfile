import { describe, expect, it } from "vitest";
import { federalHolidays, isFederalHoliday } from "./federal-holidays";

function datesFor(year: number) {
  const result = federalHolidays(year);
  if (!result.ok) throw new Error(result.reason);
  return result.value.map((h) => [h.name, h.date, h.observed]);
}

describe("federalHolidays", () => {
  it("lists 2026, with July 4 on a Saturday observed on Friday", () => {
    expect(datesFor(2026)).toEqual([
      ["New Year's Day", "2026-01-01", "2026-01-01"],
      ["Birthday of Martin Luther King, Jr.", "2026-01-19", "2026-01-19"],
      ["Washington's Birthday", "2026-02-16", "2026-02-16"],
      ["Memorial Day", "2026-05-25", "2026-05-25"],
      ["Juneteenth National Independence Day", "2026-06-19", "2026-06-19"],
      ["Independence Day", "2026-07-04", "2026-07-03"],
      ["Labor Day", "2026-09-07", "2026-09-07"],
      ["Columbus Day", "2026-10-12", "2026-10-12"],
      ["Veterans Day", "2026-11-11", "2026-11-11"],
      ["Thanksgiving Day", "2026-11-26", "2026-11-26"],
      ["Christmas Day", "2026-12-25", "2026-12-25"],
    ]);
  });

  it("moves a Sunday holiday to Monday", () => {
    const july = datesFor(2027).find(([name]) => name === "Independence Day");
    expect(july).toEqual(["Independence Day", "2027-07-04", "2027-07-05"]);
    const newYear = datesFor(2023)[0];
    expect(newYear).toEqual(["New Year's Day", "2023-01-01", "2023-01-02"]);
  });

  it("moves a Saturday holiday to Friday, even into the year before", () => {
    expect(datesFor(2028)[0]).toEqual(["New Year's Day", "2028-01-01", "2027-12-31"]);
    expect(datesFor(2027).at(-1)).toEqual(["Christmas Day", "2027-12-25", "2027-12-24"]);
  });

  it("applies Juneteenth only from 2021", () => {
    expect(datesFor(2020).some(([name]) => String(name).startsWith("Juneteenth"))).toBe(false);
    expect(datesFor(2021).find(([name]) => String(name).startsWith("Juneteenth"))).toEqual([
      "Juneteenth National Independence Day",
      "2021-06-19",
      "2021-06-18",
    ]);
  });

  it("finds Memorial Day as the last Monday, including when May 31 is a Monday", () => {
    expect(datesFor(2027).find(([name]) => name === "Memorial Day")?.[1]).toBe("2027-05-31");
    expect(datesFor(2024).find(([name]) => name === "Memorial Day")?.[1]).toBe("2024-05-27");
  });

  it("finds nth weekdays when the month starts on the target weekday", () => {
    // 2024-09-01 is a Sunday, 2026-06-01 is a Monday; Labor Day 2026 is Sep 7, 2021 is Sep 6.
    expect(datesFor(2021).find(([name]) => name === "Labor Day")?.[1]).toBe("2021-09-06");
    expect(datesFor(2019).find(([name]) => name === "Columbus Day")?.[1]).toBe("2019-10-14");
    expect(datesFor(2026).find(([name]) => name === "Thanksgiving Day")?.[1]).toBe("2026-11-26");
  });

  it("refuses years it has no rule for", () => {
    for (const year of [1985, 2101, 2026.5, Number.NaN]) {
      expect(federalHolidays(year)).toEqual({ ok: false, reason: "year-not-supported" });
    }
  });
});

describe("isFederalHoliday", () => {
  it("is true on the holiday and on its observed day", () => {
    expect(isFederalHoliday("2026-12-25")).toEqual({ ok: true, value: true });
    expect(isFederalHoliday("2026-07-04")).toEqual({ ok: true, value: true });
    expect(isFederalHoliday("2026-07-03")).toEqual({ ok: true, value: true });
    expect(isFederalHoliday("2027-12-31")).toEqual({ ok: true, value: true });
    expect(isFederalHoliday("2027-07-05")).toEqual({ ok: true, value: true });
  });

  it("is false on ordinary days", () => {
    expect(isFederalHoliday("2026-12-24")).toEqual({ ok: true, value: false });
    expect(isFederalHoliday("2026-12-22")).toEqual({ ok: true, value: false });
    expect(isFederalHoliday("2026-07-02")).toEqual({ ok: true, value: false });
  });

  it("refuses bad dates and unsupported years", () => {
    expect(isFederalHoliday("2026-02-30")).toEqual({ ok: false, reason: "invalid-date" });
    expect(isFederalHoliday("1985-12-25")).toEqual({ ok: false, reason: "year-not-supported" });
    expect(isFederalHoliday("2101-01-01")).toEqual({ ok: false, reason: "year-not-supported" });
  });
});
