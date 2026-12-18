import { describe, expect, it } from "vitest";
import { applyCrossChecks, yearsIn } from "./cross-checks";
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

const valued = (
  field: string,
  v: string,
  quote: string,
  status: ExtractedValue["status"] = "accepted",
): ExtractedValue => ({
  field,
  value: v,
  quote,
  page: 1,
  status,
  candidates: [],
  reason: "ok",
});

describe("yearsIn", () => {
  it("finds each year once and ignores the year of a full date", () => {
    expect(yearsIn("2026 Property Taxes   $4,210.55   PAID")).toEqual(["2026"]);
    expect(yearsIn("Tax Year   Amount\n2025   $1.00\n2026   $2.00")).toEqual(["2025", "2026"]);
    expect(yearsIn("Due December 31, 2027 for 2026")).toEqual(["2026"]);
    expect(yearsIn("Paid 12/31/2027 and 2027-01-02 and Jan 5th, 2028")).toEqual([]);
    // Anything that looks like a year counts, so a quote with one more is held rather than guessed.
    expect(yearsIn("Parcel 00-00-00-1999-2000-3000")).toEqual(["1999", "2000"]);
  });
});

describe("applyCrossChecks for a lien search report", () => {
  const year = valued("current_tax_year", "2026", "Current tax year: 2026");
  const status = (quote: string) => valued("tax_status_current_year", "paid", quote);

  it("keeps a status read from the row of the current year", () => {
    const fields = {
      current_tax_year: year,
      tax_status_current_year: status("2026 Property Taxes   $1.00   PAID"),
    };
    expect(applyCrossChecks("lien-search-report", fields)).toEqual(fields);
  });

  it("holds a status read from another year's row, naming both years", () => {
    const out = applyCrossChecks("lien-search-report", {
      current_tax_year: year,
      tax_status_current_year: status("2025 Property Taxes   $1.00   PAID"),
    });
    expect(out.tax_status_current_year).toMatchObject({
      status: "needs-human",
      value: null,
      quote: null,
      page: null,
    });
    expect(out.tax_status_current_year?.reason).toContain(
      "the year 2025, not the current tax year 2026",
    );
  });

  it("holds a status whose quote shows two years or none", () => {
    const two = applyCrossChecks("lien-search-report", {
      current_tax_year: year,
      tax_status_current_year: status("2025 and 2026 Property Taxes   PAID"),
    });
    expect(two.tax_status_current_year?.reason).toContain("the year 2025 and 2026");
    const none = applyCrossChecks("lien-search-report", {
      current_tax_year: year,
      tax_status_current_year: status("Property Taxes   PAID"),
    });
    expect(none.tax_status_current_year?.reason).toContain(
      "no year, not the current tax year 2026",
    );
  });

  it("holds a status when the current year is not accepted, is not a year, or is named with another year", () => {
    const row = status("2026 Property Taxes   $1.00   PAID");
    for (const bad of [
      valued("current_tax_year", "2026", "Current tax year: 2026", "needs-human"),
      valued("current_tax_year", "last year", "Current tax year: last year"),
      valued("current_tax_year", "2026", "Current tax year: 2026 (prior year: 2025)"),
      valued("current_tax_year", "2026", "Tax years 2025 to 2027"),
    ]) {
      const out = applyCrossChecks("lien-search-report", {
        current_tax_year: bad,
        tax_status_current_year: row,
      });
      expect(out.tax_status_current_year?.status).toBe("needs-human");
      expect(out.tax_status_current_year?.reason).toContain(
        "does not clearly say which tax year is current",
      );
    }
    const missing = applyCrossChecks("lien-search-report", { tax_status_current_year: row });
    expect(missing.tax_status_current_year?.status).toBe("needs-human");
  });

  it("holds the current year itself when its quote names several years, and leaves held values alone", () => {
    const out = applyCrossChecks("lien-search-report", {
      current_tax_year: valued("current_tax_year", "2026", "2026 (prior year: 2025)"),
      tax_status_current_year: valued("tax_status_current_year", "paid", "x", "needs-human"),
    });
    expect(out.current_tax_year?.status).toBe("needs-human");
    expect(out.tax_status_current_year?.reason).toBe("ok");
  });
});

describe("applyCrossChecks for an assessor record", () => {
  const year = valued("current_tax_year", "2026", "Tax year: 2026");
  const table = (row: string) => `Year   Market Value   Taxable Value\n${row}`;

  it("keeps both values when they come from the current year's row", () => {
    const fields = {
      current_tax_year: year,
      market_value_current_year: valued(
        "market_value_current_year",
        "1.00",
        table("2026   $1.00   $2.00"),
      ),
      taxable_value_current_year: valued(
        "taxable_value_current_year",
        "2.00",
        table("2026   $1.00   $2.00"),
      ),
    };
    expect(applyCrossChecks("assessor-record", fields)).toEqual(fields);
  });

  it("holds each value from another year's row, or any value when no year is stated", () => {
    const old = table("2025   $1.00   $2.00");
    const out = applyCrossChecks("assessor-record", {
      current_tax_year: year,
      market_value_current_year: valued("market_value_current_year", "1.00", old),
      taxable_value_current_year: valued(
        "taxable_value_current_year",
        "2.00",
        table("2026   $1.00   $2.00"),
      ),
    });
    expect(out.market_value_current_year?.status).toBe("needs-human");
    expect(out.taxable_value_current_year?.status).toBe("accepted");
    const unstated = applyCrossChecks("assessor-record", {
      current_tax_year: valued("current_tax_year", "", "", "unknown"),
      market_value_current_year: valued(
        "market_value_current_year",
        "1.00",
        table("2026   $1.00   $2.00"),
      ),
    });
    expect(unstated.market_value_current_year?.status).toBe("needs-human");
  });
});

describe("applyCrossChecks for a municipal search response", () => {
  const none = valued("finding", "none-found", "No liens.");
  const balance = (v: string) => valued("balance_due", v, `Balance due: $${v}`);

  it("holds a none found next to a balance above zero", () => {
    const out = applyCrossChecks("municipal-search-response", {
      finding: none,
      balance_due: balance("312.50"),
    });
    expect(out.finding).toMatchObject({ status: "needs-human", value: null });
    expect(out.finding?.reason).toContain("balance of 312.50");
    expect(out.balance_due?.status).toBe("accepted");
  });

  it("keeps a none found with a zero balance, no balance, or a balance that is not accepted", () => {
    for (const fields of [
      { finding: none, balance_due: balance("0.00") },
      { finding: none },
      { finding: none, balance_due: valued("balance_due", "5.00", "x", "needs-human") },
      { finding: valued("finding", "items-found", "x"), balance_due: balance("312.50") },
    ]) {
      expect(applyCrossChecks("municipal-search-response", fields)).toBe(fields);
    }
  });

  it("leaves the kinds it has no check for alone", () => {
    const fields = { payoff_amount: valued("payoff_amount", "1.00", "x") };
    expect(applyCrossChecks("payoff-letter", fields)).toBe(fields);
  });
});
