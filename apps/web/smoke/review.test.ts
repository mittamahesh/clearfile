import { describe, expect, it } from "vitest";
import { judge, type Reading } from "./review.ts";
import { contractText, expectedFields } from "./synthetic.ts";

const source = contractText("pasted");
const price = expectedFields("pasted").find((want) => want.label === "Purchase price");
if (price === undefined) throw new Error("the contract has no price field");

const good: Reading = {
  display: "$412,500.00",
  accepted: true,
  chip: "Accepted",
  quote: "Purchase price: $412,500.00",
  page: 1,
};
const verdict = (reading: Reading | null) => judge("Pasted text", price, reading, source);

describe("judging one AI-read value", () => {
  it("passes a right value with a quote that is in the document", () => {
    expect(verdict(good)).toEqual({
      step: "Pasted text: Purchase price",
      pass: true,
      reason: "$412,500.00, quote on page 1",
    });
  });

  it("fails each way a value can be wrong, in plain words", () => {
    expect(verdict(null).reason).toBe("the review screen has no row for it");
    expect(
      verdict({ ...good, accepted: false, chip: "Needs a person", display: "Unknown" }).reason,
    ).toBe('not accepted (Needs a person), shows "Unknown"');
    expect(verdict({ ...good, display: "$412,000.00" }).reason).toBe(
      'expected $412,500.00, got "$412,000.00"',
    );
    expect(verdict({ ...good, quote: null }).reason).toBe("value has no quote and page");
    expect(verdict({ ...good, page: null }).reason).toBe("value has no quote and page");
    expect(verdict({ ...good, quote: "Purchase price: $999.00" }).reason).toContain(
      "quote is not in the document",
    );
    expect(verdict({ ...good, quote: "x" }).pass).toBe(false);
  });
});
