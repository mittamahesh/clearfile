import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluateTolerance, type FeeLine, type ToleranceBucket } from "./tolerance";

function line(
  id: string,
  bucket: ToleranceBucket,
  estimatedCents: number,
  finalCents: number,
): FeeLine {
  return { id, label: `Fee ${id}`, bucket, estimatedCents, finalCents };
}

function evaluate(lines: FeeLine[]) {
  const result = evaluateTolerance(lines);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe("evaluateTolerance worked examples", () => {
  it("recording fees $320.00 -> $358.00: limit $352.00, $6.00 over, cure $6.00", () => {
    const report = evaluate([line("recording", "ten-percent", 32000, 35800)]);
    expect(report.tenPercent.limitCents).toBe(35200);
    expect(report.tenPercent.overLimit).toBe(true);
    expect(report.tenPercent.cureCents).toBe(600);
    expect(report.totalCureCents).toBe(600);
    expect(report.overLimit).toBe(true);
  });

  it("is exactly at the limit: no cure", () => {
    const report = evaluate([line("recording", "ten-percent", 32000, 35200)]);
    expect(report.tenPercent.overLimit).toBe(false);
    expect(report.tenPercent.cureCents).toBe(0);
    expect(report.overLimit).toBe(false);
  });

  it("judges the ten percent bucket on its total, so a drop on one line offsets a rise on another", () => {
    const report = evaluate([
      line("recording", "ten-percent", 10000, 16000),
      line("survey", "ten-percent", 40000, 30000),
    ]);
    expect(report.tenPercent.estimatedCents).toBe(50000);
    expect(report.tenPercent.finalCents).toBe(46000);
    expect(report.tenPercent.cureCents).toBe(0);
  });

  it("rounds the limit down so a fractional cent is cured in the borrower's favour", () => {
    // 10% over $100.05 is $110.055; the limit is $110.05, so $110.06 final is a 1 cent cure.
    const report = evaluate([line("title", "ten-percent", 10005, 11006)]);
    expect(report.tenPercent.limitCents).toBe(11005);
    expect(report.tenPercent.cureCents).toBe(1);
  });

  it("cures every zero-tolerance increase in full, line by line", () => {
    const report = evaluate([
      line("origination", "zero", 100000, 100500),
      line("transfer-tax", "zero", 50000, 49000),
      line("affiliate", "zero", 0, 7500),
    ]);
    expect(report.zero.cureCents).toBe(8000);
    expect(report.zero.increases).toEqual([
      { id: "origination", label: "Fee origination", increaseCents: 500 },
      { id: "affiliate", label: "Fee affiliate", increaseCents: 7500 },
    ]);
    expect(report.zero.estimatedCents).toBe(150000);
    expect(report.zero.finalCents).toBe(157000);
    expect(report.zero.overLimit).toBe(true);
  });

  it("never cures the unlimited bucket", () => {
    const report = evaluate([line("prepaid-interest", "unlimited", 1000, 900000)]);
    expect(report.unlimited).toEqual({ estimatedCents: 1000, finalCents: 900000 });
    expect(report.totalCureCents).toBe(0);
    expect(report.overLimit).toBe(false);
  });

  it("adds the cures of all buckets", () => {
    const report = evaluate([
      line("a", "zero", 100, 150),
      line("b", "ten-percent", 1000, 1200),
      line("c", "unlimited", 5, 5000),
    ]);
    expect(report.zero.cureCents).toBe(50);
    expect(report.tenPercent.cureCents).toBe(100);
    expect(report.totalCureCents).toBe(150);
  });

  it("handles no lines", () => {
    const report = evaluate([]);
    expect(report.totalCureCents).toBe(0);
    expect(report.overLimit).toBe(false);
  });
});

describe("evaluateTolerance bad input", () => {
  it("rejects unusable lines instead of guessing", () => {
    const base = line("a", "zero", 1, 1);
    const cases: [FeeLine[], string][] = [
      [[{ ...base, id: "" }], "invalid-line-id"],
      [[{ ...base, id: 5 as unknown as string }], "invalid-line-id"],
      [[base, base], "duplicate-line-id"],
      [[{ ...base, bucket: "other" as ToleranceBucket }], "invalid-bucket"],
      [[{ ...base, estimatedCents: 1.5 }], "invalid-amount"],
      [[{ ...base, finalCents: Number.NaN }], "invalid-amount"],
      [[{ ...base, estimatedCents: -1 }], "invalid-amount"],
      [[{ ...base, finalCents: -1 }], "invalid-amount"],
      [
        [{ ...base, estimatedCents: 3_000_000_000_000_000, finalCents: 2_000_000_000_000_000 }],
        "out-of-range",
      ],
    ];
    for (const [lines, reason] of cases) {
      expect(evaluateTolerance(lines)).toEqual({ ok: false, reason });
    }
  });
});

describe("evaluateTolerance properties", () => {
  const bucket = fc.constantFrom<ToleranceBucket>("zero", "ten-percent", "unlimited");
  const money = fc.integer({ min: 0, max: 100_000_000 });
  const lines = fc
    .array(fc.record({ bucket, estimatedCents: money, finalCents: money }), { maxLength: 15 })
    .map((items) => items.map((item, i) => ({ ...item, id: `line-${i}`, label: `Line ${i}` })));

  it("cure is never negative and totals add up", () => {
    fc.assert(
      fc.property(lines, (items) => {
        const report = evaluate(items);
        expect(report.zero.cureCents).toBeGreaterThanOrEqual(0);
        expect(report.tenPercent.cureCents).toBeGreaterThanOrEqual(0);
        expect(report.totalCureCents).toBe(report.zero.cureCents + report.tenPercent.cureCents);
        expect(report.overLimit).toBe(report.totalCureCents > 0);
      }),
    );
  });

  it("cure is zero when every final is at or below its estimate", () => {
    fc.assert(
      fc.property(lines, (items) => {
        const lowered = items.map((l) => ({
          ...l,
          finalCents: Math.min(l.finalCents, l.estimatedCents),
        }));
        const report = evaluate(lowered);
        expect(report.totalCureCents).toBe(0);
        expect(report.overLimit).toBe(false);
      }),
    );
  });

  it("the ten percent cure is exactly what brings the final total back to the limit", () => {
    fc.assert(
      fc.property(money, money, (estimate, final) => {
        const report = evaluate([line("x", "ten-percent", estimate, final)]);
        const { limitCents, cureCents } = report.tenPercent;
        // The limit is at most 110% of the estimate and less than one cent below it.
        expect(limitCents * 100 <= estimate * 110).toBe(true);
        expect((limitCents + 1) * 100 > estimate * 110).toBe(true);
        expect(final - cureCents <= limitCents).toBe(true);
        expect(cureCents === 0 || final - cureCents === limitCents).toBe(true);
      }),
    );
  });

  it("a zero tolerance cure never goes below the net increase of the bucket", () => {
    fc.assert(
      fc.property(lines, (items) => {
        const report = evaluate(items);
        expect(report.zero.cureCents).toBeGreaterThanOrEqual(
          report.zero.finalCents - report.zero.estimatedCents,
        );
      }),
    );
  });
});
