import { describe, expect, it } from "vitest";
import { decideValue } from "./resale-decide";
import { SCAN_REASON } from "./scan-rule";

const doc = {
  pages: [
    {
      page: 1,
      lines: ["Regular assessment: $250.00 per quarter", "Managing agent: Example Management LLC"],
    },
    { page: 2, lines: ["Fee $90.00 payable to Example Management LLC"], source: "scan" as const },
  ],
};
const money = { type: "money" } as const;
const text = { type: "text" } as const;
const good = { value: "250.00", quote: "Regular assessment: $250.00 per quarter", page: 1 };

describe("decideValue", () => {
  it("accepts a value both reads give, with a quote on the page", () => {
    const result = decideValue("amount", money, [good, good], 0, doc);
    expect(result).toMatchObject({ status: "accepted", value: "250.00", page: 1 });
    expect(result.candidates).toHaveLength(2);
  });

  it("compares text on its letters, not its spacing or case", () => {
    const a = {
      value: "Example Management LLC",
      quote: "Managing agent: Example Management LLC",
      page: 1,
    };
    const b = {
      value: "example  management llc",
      quote: "Managing agent: Example Management LLC",
      page: 1,
    };
    expect(decideValue("agent", text, [a, b], 0, doc).status).toBe("accepted");
  });

  it("is unknown when no read found it, and says if reads failed", () => {
    const empty = { value: null, quote: null, page: null };
    expect(decideValue("amount", money, [empty, null], 0, doc)).toMatchObject({
      status: "unknown",
      value: null,
      candidates: [],
    });
    expect(decideValue("amount", money, [null, null], 2, doc).reason).toContain("2 read(s) failed");
  });

  it("sends a value only one read found to a person, with the candidate kept", () => {
    const result = decideValue("amount", money, [good, null], 0, doc);
    expect(result).toMatchObject({
      status: "needs-human",
      value: null,
      reason: "Not every read found the value.",
    });
    expect(result.candidates).toHaveLength(1);
  });

  it("does not confirm a value when a read failed", () => {
    expect(decideValue("amount", money, [good, null], 1, doc).reason).toContain(
      "cannot be confirmed",
    );
  });

  it("sends disagreeing reads to a person with both candidates", () => {
    const other = { ...good, value: "300.00" };
    const result = decideValue("amount", money, [good, other], 0, doc);
    expect(result.status).toBe("needs-human");
    expect(result.reason).toContain("disagree");
    expect(result.candidates.map((c) => c.value)).toEqual(["250.00", "300.00"]);
  });

  it("sends a value whose quote is not on the page to a person, never accepts it", () => {
    const invented = { value: "250.00", quote: "Regular assessment: $250.00 per year", page: 1 };
    const result = decideValue("amount", money, [invented, invented], 0, doc);
    expect(result.status).toBe("needs-human");
    expect(result.value).toBeNull();
    expect(result.reason).toContain("the quote is not on the cited page");
    expect(result.candidates[0]?.verified).toBe(false);
  });

  it("never accepts a value from a scanned page", () => {
    const scanned = {
      value: "90.00",
      quote: "Fee $90.00 payable to Example Management LLC",
      page: 2,
    };
    expect(decideValue("amount", money, [scanned, scanned], 0, doc)).toMatchObject({
      status: "needs-human",
      reason: SCAN_REASON,
      value: null,
    });
  });
});
