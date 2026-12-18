import { describe, expect, it } from "vitest";
import { datesInText, highlightLine, lineViews, pageHasHit } from "./highlight";

describe("highlightLine", () => {
  it("marks just the quote inside a line", () => {
    expect(highlightLine("Payoff amount: $212,400.18 as of today", "$212,400.18")).toEqual([
      { text: "Payoff amount: ", hit: false },
      { text: "$212,400.18", hit: true },
      { text: " as of today", hit: false },
    ]);
  });

  it("ignores case and extra spaces in the quote", () => {
    const parts = highlightLine("Per Diem: $38.42", "  per   diem:  $38.42 ");
    expect(parts).toEqual([{ text: "Per Diem: $38.42", hit: true }]);
  });

  it("marks a whole line that is only part of a quote that runs across lines", () => {
    const quote = "Closing date: December 22, 2026 and then more";
    expect(highlightLine("Closing date: December 22, 2026", quote)).toEqual([
      { text: "Closing date: December 22, 2026", hit: true },
    ]);
  });

  it("leaves a line untouched when nothing matches, and short or blank lines alone", () => {
    expect(highlightLine("Something else", "$38.42")).toEqual([
      { text: "Something else", hit: false },
    ]);
    expect(highlightLine("   ", "$38.42")).toEqual([{ text: "   ", hit: false }]);
    expect(highlightLine("a", "a b c d")).toEqual([{ text: "a", hit: false }]);
    expect(highlightLine("Anything", null)).toEqual([{ text: "Anything", hit: false }]);
  });
});

describe("lineViews and pageHasHit", () => {
  it("gives every line and part a stable key", () => {
    const views = lineViews(2, ["one", "per diem $38.42"], "$38.42");
    expect(views.map((v) => v.key)).toEqual(["2.0", "2.1"]);
    expect(views[1]?.parts.map((p) => [p.key, p.hit])).toEqual([
      ["2.1.0", false],
      ["2.1.1", true],
    ]);
  });

  it("knows whether a page carries the highlight", () => {
    expect(pageHasHit(["a", "b $38.42"], "$38.42")).toBe(true);
    expect(pageHasHit(["a", "b"], "$38.42")).toBe(false);
    expect(pageHasHit(["a"], null)).toBe(false);
  });
});

describe("datesInText", () => {
  it("reads written and ISO dates in order, once each", () => {
    expect(
      datesInText("Closing on January 8, 2027 or Jan. 15th, 2027, not Jan 8, 2027 or 2027-02-01."),
    ).toEqual(["2027-01-08", "2027-01-15", "2027-02-01"]);
  });

  it("skips words that are not months and repeats of an ISO date", () => {
    expect(datesInText("Funday 3, 2027 and 2027-02-01 2027-02-01")).toEqual(["2027-02-01"]);
  });
});
