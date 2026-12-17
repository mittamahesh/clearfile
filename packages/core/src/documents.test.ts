import { describe, expect, it } from "vitest";
import { checkExtraction, quoteIsOnPage } from "./documents";
import type { ExtractedValue } from "./schemas";
import { makeDocument } from "./testing";

const doc = makeDocument();

describe("quoteIsOnPage", () => {
  it("finds a verbatim quote on the cited page", () => {
    expect(quoteIsOnPage(doc, 1, "Payoff amount: $201,900.18")).toBe(true);
    expect(quoteIsOnPage(doc, 2, "Wire to First Bank")).toBe(true);
  });

  it("ignores extra spacing but not different words or digits", () => {
    expect(quoteIsOnPage(doc, 1, "Payoff   amount:  $201,900.18")).toBe(true);
    expect(quoteIsOnPage(doc, 1, "Payoff amount: $201,900.19")).toBe(false);
  });

  it("is false on the wrong page, a missing page, or an empty quote", () => {
    expect(quoteIsOnPage(doc, 2, "Payoff amount")).toBe(false);
    expect(quoteIsOnPage(doc, 9, "Payoff amount")).toBe(false);
    expect(quoteIsOnPage(doc, 0, "Payoff amount")).toBe(false);
    expect(quoteIsOnPage(doc, 1, "   ")).toBe(false);
  });
});

describe("checkExtraction", () => {
  const accepted: ExtractedValue = {
    value: 201900.18,
    quote: "Payoff amount: $201,900.18",
    page: 1,
    status: "accepted",
  };

  it("keeps a value whose quote is on its page", () => {
    expect(checkExtraction(doc, accepted)).toBe(accepted);
  });

  it("makes a value unknown when its quote is not on the page", () => {
    expect(checkExtraction(doc, { ...accepted, page: 2 })).toMatchObject({
      value: null,
      status: "unknown",
    });
  });

  it("leaves values that were not accepted as they are", () => {
    const unsure: ExtractedValue = { value: "x", quote: "nowhere", page: 1, status: "needs-human" };
    expect(checkExtraction(doc, unsure)).toBe(unsure);
  });
});
