import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "./iso-date";
import {
  dayCount,
  daysInYearBasis,
  isPayoffStale,
  payoffTotal,
  perDiem,
  prorateAnnualPropertyTax,
  prorateByPeriod,
  prorateHoaDues,
} from "./prorations";

describe("dayCount", () => {
  it("counts actual days from start up to, not including, end", () => {
    expect(dayCount("2026-01-01", "2027-01-01", "actual/365")).toEqual({ ok: true, value: 365 });
    expect(dayCount("2028-01-01", "2029-01-01", "actual/365")).toEqual({ ok: true, value: 366 });
    expect(dayCount("2026-03-01", "2026-03-01", "actual/365")).toEqual({ ok: true, value: 0 });
  });

  it("counts 30/360 with every month 30 days long", () => {
    expect(dayCount("2026-01-01", "2027-01-01", "30/360")).toEqual({ ok: true, value: 360 });
    expect(dayCount("2026-02-01", "2026-03-01", "30/360")).toEqual({ ok: true, value: 30 });
    expect(dayCount("2026-01-15", "2026-02-14", "30/360")).toEqual({ ok: true, value: 29 });
    // Day 31 on the end date becomes 30 only when the start day is 30 or more.
    expect(dayCount("2026-01-31", "2026-03-31", "30/360")).toEqual({ ok: true, value: 60 });
    expect(dayCount("2026-01-30", "2026-03-31", "30/360")).toEqual({ ok: true, value: 60 });
    expect(dayCount("2026-01-01", "2026-03-31", "30/360")).toEqual({ ok: true, value: 90 });
    expect(dayCount("2026-03-31", "2026-04-01", "30/360")).toEqual({ ok: true, value: 1 });
  });

  it("refuses bad or reversed dates", () => {
    expect(dayCount("bad", "2026-01-01", "actual/365")).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(dayCount("2026-01-01", "bad", "actual/365")).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(dayCount("2026-01-02", "2026-01-01", "30/360")).toEqual({
      ok: false,
      reason: "end-before-start",
    });
  });
});

describe("perDiem", () => {
  it("divides an annual amount by 365 or 360, rounding half-up", () => {
    expect(daysInYearBasis("actual/365")).toBe(365);
    expect(daysInYearBasis("30/360")).toBe(360);
    expect(perDiem(365000, "actual/365")).toEqual({ ok: true, value: 1000 });
    expect(perDiem(360000, "30/360")).toEqual({ ok: true, value: 1000 });
    expect(perDiem(100000, "30/360")).toEqual({ ok: true, value: 278 });
    expect(perDiem(1.5, "30/360")).toEqual({ ok: false, reason: "invalid-cents" });
  });
});

describe("prorateAnnualPropertyTax", () => {
  const base = { annualTaxCents: 365000, taxYear: 2026, basis: "actual/365" as const };

  it("splits a calendar-year tax by closing date, buyer owning the closing day", () => {
    const result = prorateAnnualPropertyTax({
      ...base,
      closingDate: "2026-07-01",
      closingDayOwner: "buyer",
    });
    // Jan 1 through Jun 30 is 181 days; 181 * $10.00 per day.
    expect(result).toEqual({
      ok: true,
      value: {
        periodDays: 365,
        sellerDays: 181,
        buyerDays: 184,
        sellerShareCents: 181000,
        buyerShareCents: 184000,
      },
    });
  });

  it("gives the closing day to the seller when asked", () => {
    const result = prorateAnnualPropertyTax({
      ...base,
      closingDate: "2026-07-01",
      closingDayOwner: "seller",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { sellerDays: 182, buyerDays: 183, sellerShareCents: 182000 },
    });
  });

  it("works on a 30/360 basis", () => {
    const result = prorateAnnualPropertyTax({
      annualTaxCents: 360000,
      taxYear: 2026,
      basis: "30/360",
      closingDate: "2026-07-01",
      closingDayOwner: "buyer",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { periodDays: 360, sellerDays: 180, sellerShareCents: 180000 },
    });
  });

  it("handles a leap year with the fraction on the same basis", () => {
    const result = prorateAnnualPropertyTax({
      annualTaxCents: 366000,
      taxYear: 2028,
      basis: "actual/365",
      closingDate: "2028-12-31",
      closingDayOwner: "seller",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { periodDays: 366, sellerDays: 366, buyerDays: 0, buyerShareCents: 0 },
    });
  });

  it("gives the buyer everything when the buyer owns the first day", () => {
    const result = prorateAnnualPropertyTax({
      ...base,
      closingDate: "2026-01-01",
      closingDayOwner: "buyer",
    });
    expect(result).toMatchObject({
      ok: true,
      value: { sellerDays: 0, sellerShareCents: 0, buyerShareCents: 365000 },
    });
  });

  it("rejects a closing date outside the tax year", () => {
    expect(
      prorateAnnualPropertyTax({ ...base, closingDate: "2027-01-01", closingDayOwner: "buyer" }),
    ).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(
      prorateAnnualPropertyTax({ ...base, closingDate: "2025-12-31", closingDayOwner: "buyer" }),
    ).toEqual({
      ok: false,
      reason: "invalid-input",
    });
  });
});

describe("prorateByPeriod and prorateHoaDues", () => {
  it("splits monthly HOA dues by real days", () => {
    const result = prorateHoaDues({
      duesCents: 30000,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      closingDate: "2026-12-22",
      closingDayOwner: "buyer",
    });
    // 21 seller days of 31: 30000 * 21 / 31 = 20322.58 -> 20323.
    expect(result).toEqual({
      ok: true,
      value: {
        periodDays: 31,
        sellerDays: 21,
        buyerDays: 10,
        sellerShareCents: 20323,
        buyerShareCents: 9677,
      },
    });
  });

  const period = {
    totalCents: 10000,
    periodStart: "2026-12-01",
    periodEnd: "2026-12-31",
    closingDate: "2026-12-10",
    closingDayOwner: "buyer" as const,
    basis: "actual/365" as const,
  };

  it("rejects bad input instead of guessing", () => {
    expect(prorateByPeriod({ ...period, totalCents: -1 })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(prorateByPeriod({ ...period, totalCents: 1.5 })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(prorateByPeriod({ ...period, periodEnd: "bad" })).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(prorateByPeriod({ ...period, periodEnd: "9999-12-31" })).toMatchObject({ ok: false });
    expect(prorateByPeriod({ ...period, periodStart: "bad" })).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(prorateByPeriod({ ...period, periodEnd: "2026-11-30" })).toEqual({
      ok: false,
      reason: "end-before-start",
    });
    expect(prorateByPeriod({ ...period, closingDate: "bad" })).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(prorateByPeriod({ ...period, closingDate: "2026-11-30" })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(prorateByPeriod({ ...period, closingDate: "2027-01-01" })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
  });

  it("rejects a period that is empty on the chosen basis", () => {
    // Jan 30 to Jan 30 is one real day but zero days on 30/360 (the 31st folds into the 30th).
    const result = prorateByPeriod({
      ...period,
      periodStart: "2026-01-30",
      periodEnd: "2026-01-30",
      closingDate: "2026-01-30",
      basis: "30/360",
    });
    expect(result).toEqual({ ok: false, reason: "invalid-input" });
  });

  it("buyer and seller shares always add up to the total", () => {
    const owner = fc.constantFrom("buyer", "seller" as const);
    const basis = fc.constantFrom("actual/365", "30/360" as const);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 20_000 }),
        fc.integer({ min: 0, max: 800 }),
        fc.nat(800),
        owner,
        basis,
        (total, startOffset, length, closingOffset, closingDayOwner, dayBasis) => {
          const periodStart = addDays("1995-03-15", startOffset);
          const periodEnd = periodStart.ok ? addDays(periodStart.value, length) : periodStart;
          const closing = periodStart.ok
            ? addDays(periodStart.value, Math.min(closingOffset, length))
            : periodStart;
          if (!periodStart.ok || !periodEnd.ok || !closing.ok)
            throw new Error("unexpected failure");
          const result = prorateByPeriod({
            totalCents: total,
            periodStart: periodStart.value,
            periodEnd: periodEnd.value,
            closingDate: closing.value,
            closingDayOwner,
            basis: dayBasis as "actual/365" | "30/360",
          });
          if (!result.ok) {
            expect(result.reason).toBe("invalid-input"); // only a 30/360 period of zero days
            return;
          }
          const { sellerShareCents, buyerShareCents, sellerDays, buyerDays, periodDays } =
            result.value;
          expect(sellerShareCents + buyerShareCents).toBe(total);
          expect(sellerShareCents).toBeGreaterThanOrEqual(0);
          expect(buyerShareCents).toBeGreaterThanOrEqual(0);
          expect(sellerDays + buyerDays).toBe(periodDays);
        },
      ),
    );
  });
});

describe("payoffTotal and isPayoffStale", () => {
  const payoff = {
    principalCents: 21_240_018 - 150_000 - 5_000,
    accruedInterestCents: 150_000,
    feesCents: 5_000,
    perDiemCents: 3_842,
    goodThrough: "2026-12-21",
  };

  it("adds one per diem day when closing is the day after good-through", () => {
    // Quoted $212,400.18 good through 2026-12-21, per diem $38.42, closing 2026-12-22.
    expect(payoffTotal({ ...payoff, closingDate: "2026-12-22" })).toEqual({
      ok: true,
      value: {
        totalCents: 21_240_018 + 3_842,
        extraDays: 1,
        extraInterestCents: 3_842,
        stale: true,
      },
    });
  });

  it("adds nothing on or before the good-through date", () => {
    for (const closingDate of ["2026-12-21", "2026-12-15"]) {
      expect(payoffTotal({ ...payoff, closingDate })).toEqual({
        ok: true,
        value: { totalCents: 21_240_018, extraDays: 0, extraInterestCents: 0, stale: false },
      });
    }
  });

  it("adds a per diem for every extra day", () => {
    expect(payoffTotal({ ...payoff, closingDate: "2026-12-26" })).toMatchObject({
      ok: true,
      value: { extraDays: 5, extraInterestCents: 19_210 },
    });
  });

  it("refuses bad amounts, dates and overflow", () => {
    const closingDate = "2026-12-22";
    expect(payoffTotal({ ...payoff, closingDate, principalCents: -1 })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(payoffTotal({ ...payoff, closingDate, feesCents: 0.5 })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(payoffTotal({ ...payoff, closingDate: "bad" })).toEqual({
      ok: false,
      reason: "invalid-date",
    });
    expect(
      payoffTotal({
        ...payoff,
        closingDate,
        perDiemCents: Number.MAX_SAFE_INTEGER,
        goodThrough: "2026-12-20",
      }),
    ).toEqual({
      ok: false,
      reason: "out-of-range",
    });
    expect(
      payoffTotal({ ...payoff, closingDate, principalCents: Number.MAX_SAFE_INTEGER }),
    ).toEqual({
      ok: false,
      reason: "out-of-range",
    });
  });

  it("flags a stale quote only when closing is after good-through", () => {
    expect(isPayoffStale("2026-12-21", "2026-12-22")).toEqual({ ok: true, value: true });
    expect(isPayoffStale("2026-12-21", "2026-12-21")).toEqual({ ok: true, value: false });
    expect(isPayoffStale("2026-12-21", "2026-12-01")).toEqual({ ok: true, value: false });
    expect(isPayoffStale("bad", "2026-12-01")).toEqual({ ok: false, reason: "invalid-date" });
  });

  it("total is never below the quoted amount and grows by one per diem a day", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 400 }),
        (perDiemCents, late) => {
          const closing = addDays("2026-12-21", late);
          if (!closing.ok) throw new Error("unexpected failure");
          const result = payoffTotal({ ...payoff, perDiemCents, closingDate: closing.value });
          if (!result.ok) throw new Error("unexpected failure");
          expect(result.value.totalCents).toBe(21_240_018 + perDiemCents * late);
          expect(result.value.stale).toBe(late > 0);
        },
      ),
    );
  });
});
