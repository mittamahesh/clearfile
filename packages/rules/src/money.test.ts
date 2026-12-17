import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addCents,
  allocate,
  formatMoney,
  isCents,
  mulCents,
  parseMoney,
  percentOf,
  scaleCents,
  splitEvenly,
  subCents,
  sumCents,
} from "./money";

const BIG = Number.MAX_SAFE_INTEGER;
const cents = fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 });

describe("parseMoney", () => {
  it("parses strictly formatted amounts", () => {
    expect(parseMoney("$1,234.56")).toEqual({ ok: true, value: 123456 });
    expect(parseMoney("1234.56")).toEqual({ ok: true, value: 123456 });
    expect(parseMoney("$0.05")).toEqual({ ok: true, value: 5 });
    expect(parseMoney("$12")).toEqual({ ok: true, value: 1200 });
    expect(parseMoney("$1,000")).toEqual({ ok: true, value: 100000 });
    expect(parseMoney("-$5.10")).toEqual({ ok: true, value: -510 });
    expect(parseMoney("$0.00")).toEqual({ ok: true, value: 0 });
  });

  it("rejects anything loose instead of guessing", () => {
    for (const bad of [
      "",
      "$",
      " $1.00",
      "$1.00 ",
      "$1,23.45",
      "$1,2345.00",
      "$12,34",
      "$1.5",
      "$1.500",
      "$.50",
      "1e3",
      "$-5.00",
      "(5.00)",
      "$1,234.56.78",
      "USD 5",
    ]) {
      expect(parseMoney(bad)).toEqual({ ok: false, reason: "invalid-money-format" });
    }
  });

  it("rejects amounts too large to hold exactly", () => {
    expect(parseMoney("$999,999,999,999,999,999.99")).toEqual({
      ok: false,
      reason: "out-of-range",
    });
    expect(parseMoney("-$999,999,999,999,999,999.99")).toEqual({
      ok: false,
      reason: "out-of-range",
    });
  });

  it("round-trips with formatMoney", () => {
    fc.assert(
      fc.property(cents, (value) => {
        const text = formatMoney(value);
        expect(text.ok && parseMoney(text.value)).toEqual({ ok: true, value });
      }),
    );
  });
});

describe("formatMoney", () => {
  it("formats dollars, grouping and sign", () => {
    expect(formatMoney(123456)).toEqual({ ok: true, value: "$1,234.56" });
    expect(formatMoney(5)).toEqual({ ok: true, value: "$0.05" });
    expect(formatMoney(0)).toEqual({ ok: true, value: "$0.00" });
    expect(formatMoney(-100000000)).toEqual({ ok: true, value: "-$1,000,000.00" });
  });

  it("refuses non-integer amounts", () => {
    expect(formatMoney(1.5)).toEqual({ ok: false, reason: "invalid-cents" });
    expect(formatMoney(Number.NaN)).toEqual({ ok: false, reason: "invalid-cents" });
  });
});

describe("add, sub, sum, mul", () => {
  it("does exact integer arithmetic", () => {
    expect(addCents(10, 20)).toEqual({ ok: true, value: 30 });
    expect(subCents(10, 20)).toEqual({ ok: true, value: -10 });
    expect(sumCents([1, 2, 3])).toEqual({ ok: true, value: 6 });
    expect(sumCents([])).toEqual({ ok: true, value: 0 });
    expect(mulCents(3842, 3)).toEqual({ ok: true, value: 11526 });
  });

  it("rejects floats and overflow", () => {
    expect(addCents(0.5, 1)).toEqual({ ok: false, reason: "invalid-cents" });
    expect(subCents(1, 0.5)).toEqual({ ok: false, reason: "invalid-cents" });
    expect(sumCents([1, 2.5])).toEqual({ ok: false, reason: "invalid-cents" });
    expect(mulCents(1.5, 2)).toEqual({ ok: false, reason: "invalid-cents" });
    expect(mulCents(1, 1.5)).toEqual({ ok: false, reason: "invalid-cents" });
    expect(addCents(BIG, 1)).toEqual({ ok: false, reason: "out-of-range" });
    expect(subCents(-BIG, 1)).toEqual({ ok: false, reason: "out-of-range" });
    expect(sumCents([BIG, 1])).toEqual({ ok: false, reason: "out-of-range" });
    expect(mulCents(BIG, 2)).toEqual({ ok: false, reason: "out-of-range" });
  });

  it("add then subtract returns the start", () => {
    fc.assert(
      fc.property(cents, cents, (a, b) => {
        const sum = addCents(a, b);
        expect(sum.ok && subCents(sum.value, b)).toEqual({ ok: true, value: a });
      }),
    );
  });

  it("isCents accepts only safe integers", () => {
    expect(isCents(5)).toBe(true);
    expect(isCents(5.5)).toBe(false);
    expect(isCents("5")).toBe(false);
    expect(isCents(2 ** 60)).toBe(false);
  });
});

describe("scaleCents and percentOf", () => {
  it("rounds half-up (a tie goes away from zero)", () => {
    expect(scaleCents(5, 1, 2, "half-up")).toEqual({ ok: true, value: 3 });
    expect(scaleCents(-5, 1, 2, "half-up")).toEqual({ ok: true, value: -3 });
    expect(scaleCents(4, 1, 3, "half-up")).toEqual({ ok: true, value: 1 });
    expect(scaleCents(-4, 1, 3, "half-up")).toEqual({ ok: true, value: -1 });
    expect(scaleCents(10, 1, 3, "half-up")).toEqual({ ok: true, value: 3 });
    expect(scaleCents(11, 1, 3, "half-up")).toEqual({ ok: true, value: 4 });
    expect(scaleCents(-11, 1, 3, "half-up")).toEqual({ ok: true, value: -4 });
  });

  it("floors and ceils with sign handled", () => {
    expect(scaleCents(7, 1, 2, "floor")).toEqual({ ok: true, value: 3 });
    expect(scaleCents(-7, 1, 2, "floor")).toEqual({ ok: true, value: -4 });
    expect(scaleCents(7, 1, 2, "ceil")).toEqual({ ok: true, value: 4 });
    expect(scaleCents(-7, 1, 2, "ceil")).toEqual({ ok: true, value: -3 });
  });

  it("returns exact results with no rounding needed, whatever the rule", () => {
    for (const rounding of ["half-up", "floor", "ceil"] as const) {
      expect(scaleCents(10, 1, 2, rounding)).toEqual({ ok: true, value: 5 });
    }
  });

  it("validates the fraction and the amount", () => {
    expect(scaleCents(1, 1, 0, "floor")).toEqual({ ok: false, reason: "invalid-fraction" });
    expect(scaleCents(1, 1, -2, "floor")).toEqual({ ok: false, reason: "invalid-fraction" });
    expect(scaleCents(1, 0.5, 2, "floor")).toEqual({ ok: false, reason: "invalid-fraction" });
    expect(scaleCents(1, 1, 0.5, "floor")).toEqual({ ok: false, reason: "invalid-fraction" });
    expect(scaleCents(1.5, 1, 2, "floor")).toEqual({ ok: false, reason: "invalid-cents" });
    expect(scaleCents(BIG, 2, 1, "floor")).toEqual({ ok: false, reason: "out-of-range" });
  });

  it("computes percentages in basis points", () => {
    expect(percentOf(35200, 1000, "half-up")).toEqual({ ok: true, value: 3520 });
    expect(percentOf(1, 5000, "half-up")).toEqual({ ok: true, value: 1 });
    expect(percentOf(1, 4999, "half-up")).toEqual({ ok: true, value: 0 });
    expect(percentOf(100000, 625, "floor")).toEqual({ ok: true, value: 6250 });
  });

  it("floor <= half-up <= ceil, and they differ by less than one cent of rounding", () => {
    fc.assert(
      fc.property(cents, fc.integer({ min: 0, max: 100_000 }), (amount, bps) => {
        const f = scaleCents(amount, bps, 10_000, "floor");
        const h = scaleCents(amount, bps, 10_000, "half-up");
        const c = scaleCents(amount, bps, 10_000, "ceil");
        if (!f.ok || !h.ok || !c.ok) throw new Error("unexpected failure");
        expect(f.value <= h.value && h.value <= c.value).toBe(true);
        expect(c.value - f.value <= 1).toBe(true);
      }),
    );
  });
});

describe("allocate and splitEvenly", () => {
  it("allocates by the largest remainder", () => {
    expect(allocate(100, [1, 1, 1])).toEqual({ ok: true, value: [34, 33, 33] });
    expect(allocate(10, [1, 2])).toEqual({ ok: true, value: [3, 7] });
    expect(allocate(5, [1, 1, 3])).toEqual({ ok: true, value: [1, 1, 3] });
    expect(allocate(7, [3, 3, 1])).toEqual({ ok: true, value: [3, 3, 1] });
    expect(allocate(1, [1, 1, 1])).toEqual({ ok: true, value: [1, 0, 0] });
    expect(allocate(-100, [1, 1, 1])).toEqual({ ok: true, value: [-34, -33, -33] });
    expect(allocate(0, [1, 2])).toEqual({ ok: true, value: [0, 0] });
  });

  it("gives leftover cents to the biggest fractional remainders first", () => {
    // 10 split 3:3:4 is 3, 3, 4 exactly; 11 split 5:3:3 -> 5.0, 3.0, 3.0 exact; try uneven remainders.
    expect(allocate(10, [1, 1, 1, 7])).toEqual({ ok: true, value: [1, 1, 1, 7] });
    expect(allocate(3, [1, 2, 2])).toEqual({ ok: true, value: [1, 1, 1] });
    expect(allocate(2, [3, 1, 1])).toEqual({ ok: true, value: [1, 1, 0] });
  });

  it("never allocates to a zero weight when leftovers exist", () => {
    expect(allocate(3, [1, 0, 1, 1])).toEqual({ ok: true, value: [1, 0, 1, 1] });
    expect(allocate(2, [1, 0, 1, 1])).toEqual({ ok: true, value: [1, 0, 1, 0] });
  });

  it("rejects bad weights and totals", () => {
    expect(allocate(10, [])).toEqual({ ok: false, reason: "invalid-weights" });
    expect(allocate(10, [0, 0])).toEqual({ ok: false, reason: "invalid-weights" });
    expect(allocate(10, [1, -1])).toEqual({ ok: false, reason: "invalid-weights" });
    expect(allocate(10, [1, 0.5])).toEqual({ ok: false, reason: "invalid-weights" });
    expect(allocate(1.5, [1])).toEqual({ ok: false, reason: "invalid-cents" });
  });

  it("splits evenly with extras to the first shares", () => {
    expect(splitEvenly(100, 3)).toEqual({ ok: true, value: [34, 33, 33] });
    expect(splitEvenly(-1, 2)).toEqual({ ok: true, value: [-1, 0] });
    expect(splitEvenly(10, 0)).toEqual({ ok: false, reason: "invalid-weights" });
    expect(splitEvenly(10, 1.5)).toEqual({ ok: false, reason: "invalid-weights" });
    expect(splitEvenly(10, 100_001)).toEqual({ ok: false, reason: "invalid-weights" });
  });

  it("shares always add up to the original total", () => {
    fc.assert(
      fc.property(
        cents,
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 12 }),
        (total, weights) => {
          const shares = allocate(total, weights);
          if (weights.every((w) => w === 0)) {
            expect(shares).toEqual({ ok: false, reason: "invalid-weights" });
            return;
          }
          expect(shares.ok && sumCents(shares.value)).toEqual({ ok: true, value: total });
          if (shares.ok) {
            // Each share is within one cent of its exact proportion.
            const weightSum = weights.reduce((a, b) => a + b, 0);
            shares.value.forEach((share, i) => {
              const exact = (total * (weights[i] as number)) / weightSum;
              expect(Math.abs(share - exact) < 1 + 1e-6).toBe(true);
            });
          }
        },
      ),
    );
  });

  it("an even split is within one cent across shares and sums to the total", () => {
    fc.assert(
      fc.property(cents, fc.integer({ min: 1, max: 50 }), (total, parts) => {
        const shares = splitEvenly(total, parts);
        if (!shares.ok) throw new Error("unexpected failure");
        expect(shares.value).toHaveLength(parts);
        expect(Math.max(...shares.value) - Math.min(...shares.value) <= 1).toBe(true);
        expect(sumCents(shares.value)).toEqual({ ok: true, value: total });
      }),
    );
  });
});
