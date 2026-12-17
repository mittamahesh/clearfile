import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "./iso-date";
import { isPayoffStale, payoffTotal } from "./prorations";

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
