import { describe, expect, it } from "vitest";
import { transferFeeTotal } from "./resale-fees";
import { fact } from "./resale-support";

const fee = (id: string, amount: string | null, payee: string | null = null) => ({
  id,
  amount: fact(amount),
  description: fact("transfer fee"),
  payee: fact(payee),
});

describe("transferFeeTotal", () => {
  it("adds the fees in cents when every amount was read", () => {
    const result = transferFeeTotal([
      fee("a", "250.00", "Example Management LLC"),
      fee("b", "75.50"),
    ]);
    expect(result.totalCents).toBe(32_550);
    expect(result.reason).toBeNull();
    expect(result.rows.map((row) => [row.amountCents, row.payee])).toEqual([
      [25_000, "Example Management LLC"],
      [7_550, null],
    ]);
  });

  it("gives no total, and says how many are missing, when one amount was not read", () => {
    const result = transferFeeTotal([fee("a", "250.00"), fee("b", null), fee("c", "50.00")]);
    expect(result.totalCents).toBeNull();
    expect(result.reason).toContain("1 of 3 fee amounts were not read");
    expect(result.rows[0]?.amountCents).toBe(25_000);
  });

  it("treats an amount that does not parse as not read", () => {
    expect(transferFeeTotal([fee("a", "lots")]).totalCents).toBeNull();
  });

  it("gives no total when there are no itemised fees, which is not zero", () => {
    expect(transferFeeTotal([])).toMatchObject({ totalCents: null, rows: [] });
    expect(transferFeeTotal([]).reason).toContain("No itemised fees");
  });

  it("gives no total when the sum is too large to hold", () => {
    const huge = "60000000000000.00";
    const result = transferFeeTotal([fee("a", huge), fee("b", huge)]);
    expect(result.totalCents).toBeNull();
    expect(result.reason).toContain("too large to add up");
  });
});
