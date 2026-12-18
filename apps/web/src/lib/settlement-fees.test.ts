import type { FeesView } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { buildFeesModel } from "./settlement-fees";

const line = (
  id: string,
  bucket: "zero" | "ten-percent" | "unlimited",
  est: number,
  fin: number,
) => ({
  id,
  label: id,
  bucket,
  estimatedCents: est,
  finalCents: fin,
  display: { estimated: `e${est}`, final: `f${fin}` },
});

const base: FeesView = {
  status: "ready",
  reason: null,
  lines: [],
  tenPercent: { estimatedCents: 0, finalCents: 0, limitCents: 0, overCents: 0, overLimit: false },
  zeroIncreaseCents: 0,
  cureCents: 0,
  creditsAppliedCents: 0,
  cureOutstandingCents: 0,
  display: {
    tenEstimated: "$0.00",
    tenFinal: "$0.00",
    tenLimit: "$0.00",
    tenOver: "$0.00",
    cure: "$0.00",
    credits: "$0.00",
    cureOutstanding: "$0.00",
  },
};

describe("buildFeesModel", () => {
  it("names a zero-tolerance increase and cures it with a credit", () => {
    const fees: FeesView = {
      ...base,
      lines: [line("origination", "zero", 100_00, 112_00), line("appraisal", "zero", 50_00, 40_00)],
      cureCents: 12_00,
      cureOutstandingCents: 12_00,
      display: { ...base.display, cureOutstanding: "$12.00" },
    };
    const open = buildFeesModel(fees).groups[0]?.rows;
    expect(open?.[0]).toMatchObject({ change: "+$12.00", rose: true, flagged: true });
    expect(open?.[0]?.result.label).toBe("Over by $12.00");
    expect(open?.[1]).toMatchObject({ change: "-$10.00", rose: false, flagged: false });
    const cured = buildFeesModel({
      ...fees,
      cureOutstandingCents: 0,
      creditsAppliedCents: 12_00,
      display: { ...fees.display, credits: "$12.00", cureOutstanding: "$0.00" },
    });
    expect(cured.groups[0]?.rows[0]?.result.label).toBe("Cured by credit");
    expect(cured.canAddCredit).toBe(false);
  });

  it("says nothing needs a credit when every fee is inside its limit", () => {
    const model = buildFeesModel({ ...base, lines: [line("interest", "unlimited", 10, 20)] });
    expect(model.note).toBe("Every fee is within its limit. Nothing needs a credit.");
    expect(model.groups[0]?.rows[0]).toMatchObject({ limit: "No cap", flagged: false });
  });

  it("carries the reason when the fees are unknown", () => {
    expect(buildFeesModel({ ...base, status: "unknown", reason: "not read" })).toMatchObject({
      status: "unknown",
      reason: "not read",
      owed: null,
      canAddCredit: false,
    });
  });
});
