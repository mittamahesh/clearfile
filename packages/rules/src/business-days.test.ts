import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  cdPresumedReceipt,
  earliestClosingDate,
  earliestClosingDateFromMailing,
  isBusinessDay,
} from "./business-days";
import { addDays, weekdayOf } from "./iso-date";

describe("isBusinessDay (TRID)", () => {
  it("counts Saturdays but not Sundays", () => {
    expect(isBusinessDay("2026-12-19")).toEqual({ ok: true, value: true });
    expect(isBusinessDay("2026-12-20")).toEqual({ ok: true, value: false });
    expect(isBusinessDay("2026-12-21")).toEqual({ ok: true, value: true });
  });

  it("excludes federal holidays and observed days", () => {
    expect(isBusinessDay("2026-12-25")).toEqual({ ok: true, value: false });
    expect(isBusinessDay("2026-07-03")).toEqual({ ok: true, value: false });
    expect(isBusinessDay("2026-11-26")).toEqual({ ok: true, value: false });
  });

  it("passes errors through", () => {
    expect(isBusinessDay("2026-02-30")).toEqual({ ok: false, reason: "invalid-date" });
    expect(isBusinessDay("1900-01-02")).toEqual({ ok: false, reason: "year-not-supported" });
  });
});

describe("addBusinessDays", () => {
  it("skips Sundays and holidays going forward", () => {
    expect(addBusinessDays("2026-12-18", 3)).toEqual({ ok: true, value: "2026-12-22" });
    expect(addBusinessDays("2026-12-22", 3)).toEqual({ ok: true, value: "2026-12-26" });
    expect(addBusinessDays("2026-07-02", 1)).toEqual({ ok: true, value: "2026-07-06" });
  });

  it("goes backward with a negative count", () => {
    expect(addBusinessDays("2026-12-26", -3)).toEqual({ ok: true, value: "2026-12-22" });
    expect(addBusinessDays("2026-12-21", -1)).toEqual({ ok: true, value: "2026-12-19" });
  });

  it("returns the start date for zero", () => {
    expect(addBusinessDays("2026-12-20", 0)).toEqual({ ok: true, value: "2026-12-20" });
  });

  it("handles a start that is itself a Sunday or holiday", () => {
    expect(addBusinessDays("2026-12-25", 1)).toEqual({ ok: true, value: "2026-12-26" });
    expect(addBusinessDays("2026-12-20", 1)).toEqual({ ok: true, value: "2026-12-21" });
  });

  it("refuses bad input", () => {
    expect(addBusinessDays("nope", 1)).toEqual({ ok: false, reason: "invalid-date" });
    expect(addBusinessDays("2026-12-18", 1.5)).toEqual({ ok: false, reason: "invalid-date" });
    expect(addBusinessDays("2026-12-18", 10_001)).toEqual({ ok: false, reason: "too-many-days" });
    expect(addBusinessDays("2026-12-18", -10_001)).toEqual({ ok: false, reason: "too-many-days" });
  });

  it("stops at the edge of the supported years", () => {
    expect(addBusinessDays("2100-12-30", 3)).toEqual({ ok: false, reason: "year-not-supported" });
    expect(addBusinessDays("1986-01-03", -3)).toEqual({ ok: false, reason: "year-not-supported" });
  });

  it("never lands on a Sunday or a federal holiday, and moves forward", () => {
    const day = fc.integer({ min: 0, max: 30_000 });
    fc.assert(
      fc.property(day, fc.integer({ min: 1, max: 60 }), (offset, n) => {
        const start = addDays("1990-01-01", offset);
        if (!start.ok) throw new Error("unexpected failure");
        const result = addBusinessDays(start.value, n);
        if (!result.ok) throw new Error(`unexpected failure ${result.reason}`);
        expect(weekdayOf(result.value)).not.toEqual({ ok: true, value: 0 });
        expect(isBusinessDay(result.value)).toEqual({ ok: true, value: true });
        expect(result.value > start.value).toBe(true);
      }),
    );
  });

  it("adding then subtracting returns the start when the start is a business day", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 30_000 }),
        fc.integer({ min: 1, max: 40 }),
        (offset, n) => {
          const start = addDays("1990-01-01", offset);
          if (!start.ok) throw new Error("unexpected failure");
          const open = isBusinessDay(start.value);
          if (!open.ok || !open.value) return;
          const forward = addBusinessDays(start.value, n);
          if (!forward.ok) throw new Error("unexpected failure");
          expect(addBusinessDays(forward.value, -n)).toEqual({ ok: true, value: start.value });
        },
      ),
    );
  });
});

describe("Closing Disclosure waiting period", () => {
  it("allows closing three business days after receipt", () => {
    expect(earliestClosingDate("2026-12-18")).toEqual({ ok: true, value: "2026-12-22" });
    expect(earliestClosingDate("2026-12-22")).toEqual({ ok: true, value: "2026-12-26" });
    expect(earliestClosingDate("2026-12-14")).toEqual({ ok: true, value: "2026-12-17" });
  });

  it("presumes receipt three business days after mailing", () => {
    expect(cdPresumedReceipt("2026-12-18")).toEqual({ ok: true, value: "2026-12-22" });
  });

  it("adds the wait on top of presumed receipt when mailed", () => {
    expect(earliestClosingDateFromMailing("2026-12-22")).toEqual({ ok: true, value: "2026-12-30" });
    expect(earliestClosingDateFromMailing("bad")).toEqual({ ok: false, reason: "invalid-date" });
  });

  it("passes errors through", () => {
    expect(earliestClosingDate("bad")).toEqual({ ok: false, reason: "invalid-date" });
  });
});
