import { describe, expect, it } from "vitest";
import { applyCrossChecks } from "./cross-checks";
import type { ExtractedValue } from "./types";

const value = (
  field: string,
  v: string | null,
  status: ExtractedValue["status"],
): ExtractedValue => ({
  field,
  value: v,
  quote: v === null ? null : "quote",
  page: v === null ? null : 1,
  status,
  candidates: [],
  reason: "ok",
});

describe("applyCrossChecks", () => {
  it("keeps monthly dues when the frequency is monthly", () => {
    const fields = {
      monthly_dues: value("monthly_dues", "54.19", "accepted"),
      assessment_frequency: value("assessment_frequency", "monthly", "accepted"),
    };
    expect(applyCrossChecks("hoa-statement", fields)).toBe(fields);
  });

  it("holds dues for every other frequency, naming it", () => {
    for (const frequency of ["quarterly", "semi-annually", "annually"]) {
      const out = applyCrossChecks("hoa-statement", {
        monthly_dues: value("monthly_dues", "225.00", "accepted"),
        assessment_frequency: value("assessment_frequency", frequency, "accepted"),
      });
      expect(out.monthly_dues).toMatchObject({ status: "needs-human", value: null, quote: null });
      expect(out.monthly_dues?.reason).toContain(
        `This amount is charged ${frequency}, not monthly`,
      );
    }
  });

  it("holds dues when the frequency is missing, unknown or not accepted", () => {
    const dues = value("monthly_dues", "225.00", "accepted");
    const missing = applyCrossChecks("hoa-statement", { monthly_dues: dues });
    expect(missing.monthly_dues?.status).toBe("needs-human");
    for (const frequency of [
      value("assessment_frequency", null, "unknown"),
      value("assessment_frequency", null, "needs-human"),
    ]) {
      const out = applyCrossChecks("hoa-statement", {
        monthly_dues: dues,
        assessment_frequency: frequency,
      });
      expect(out.monthly_dues?.reason).toContain("does not clearly say");
    }
  });

  it("leaves dues that were not accepted, and other kinds, alone", () => {
    const held = { monthly_dues: value("monthly_dues", null, "needs-human") };
    expect(applyCrossChecks("hoa-statement", held)).toBe(held);
    const other = { monthly_dues: value("monthly_dues", "1.00", "accepted") };
    expect(applyCrossChecks("tax-bill", other)).toBe(other);
  });
});
