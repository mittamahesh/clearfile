import { describe, expect, it } from "vitest";
import { FIELDS_BY_KIND } from "./fields";
import { amountsIn, datesIn, digitRuns, normaliseText, quoteOnPage, quoteSupports } from "./quote";
import type { DocumentInput } from "./types";

const doc: DocumentInput = {
  id: "d",
  kind: "payoff-letter",
  pages: [
    { page: 1, lines: ["Total payoff amount:", "$212,400.18"] },
    { page: 2, lines: ["ABA routing number: 135792461"] },
  ],
};

const def = (key: string) => {
  const found = FIELDS_BY_KIND["payoff-letter"].find((field) => field.key === key);
  if (!found) throw new Error(key);
  return found;
};

describe("quoteOnPage", () => {
  it("matches across line breaks, case and extra spaces", () => {
    expect(quoteOnPage("TOTAL  payoff amount: $212,400.18", doc, 1)).toBe(true);
    expect(
      quoteOnPage(
        "“Total payoff amount:”",
        { ...doc, pages: [{ page: 1, lines: ['"Total payoff amount:"'] }] },
        1,
      ),
    ).toBe(true);
  });

  it("rejects a quote on the wrong page, a missing page, or an empty quote", () => {
    expect(quoteOnPage("Total payoff amount: $212,400.18", doc, 2)).toBe(false);
    expect(quoteOnPage("Total payoff amount", doc, 9)).toBe(false);
    expect(quoteOnPage("   ", doc, 1)).toBe(false);
  });
});

describe("evidence extraction", () => {
  it("finds dates in several written forms", () => {
    expect(datesIn("good through December 21, 2026.")).toEqual(["2026-12-21"]);
    expect(datesIn("12/21/2026 and 2026-12-22 and Dec 3rd, 2026")).toEqual([
      "2026-12-22",
      "2026-12-21",
      "2026-12-03",
    ]);
    expect(datesIn("Marsh 5, 2026")).toEqual([]);
  });

  it("finds amounts and digit runs", () => {
    expect(amountsIn("pay $1,000.50 or 42")).toEqual(["1000.50", "42.00"]);
    expect(digitRuns("ABA 135 792 461, acct XXXX9082")).toEqual(["135792461", "9082"]);
  });
});

describe("quoteSupports", () => {
  it("needs a cue for the field", () => {
    expect(
      quoteSupports(def("payoff_amount"), "209000.00", "Unpaid principal balance: $209,000.00"),
    ).toBe(false);
    expect(
      quoteSupports(def("payoff_amount"), "212400.18", "Total payoff amount: $212,400.18"),
    ).toBe(true);
  });

  it("needs the quote to show the value and nothing else of its kind", () => {
    expect(
      quoteSupports(def("payoff_amount"), "212400.18", "payoff $210,500.00 or $212,400.18"),
    ).toBe(false);
    expect(quoteSupports(def("per_diem"), "37.00", "Per diem interest: $38.42")).toBe(false);
    expect(
      quoteSupports(
        def("good_through_date"),
        "2027-01-08",
        "good through January 8, 2027 or January 11, 2027",
      ),
    ).toBe(false);
    expect(
      quoteSupports(def("good_through_date"), "2026-12-21", "good through December 21, 2026"),
    ).toBe(true);
  });

  it("checks routing numbers and account suffixes digit by digit", () => {
    expect(quoteSupports(def("routing_number"), "135792461", "ABA routing number: 135792461")).toBe(
      true,
    );
    expect(quoteSupports(def("routing_number"), "135792461", "ABA routing number: 13579?461")).toBe(
      false,
    );
    expect(quoteSupports(def("account_last_four"), "9082", "Account ending: XXXXXX9082")).toBe(
      true,
    );
    expect(quoteSupports(def("account_last_four"), "4417", "Account ending: 9082")).toBe(false);
  });

  it("checks text values without regard to case or spacing", () => {
    expect(
      quoteSupports(def("payee_name"), "Harbor Mortgage", "Pay to: HARBOR  mortgage servicing"),
    ).toBe(true);
    expect(quoteSupports(def("payee_name"), "Other Bank", "Pay to: Harbor Mortgage")).toBe(false);
    expect(normaliseText("  A B ")).toBe("a b");
  });
});
