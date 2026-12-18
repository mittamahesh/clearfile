import { describe, expect, it } from "vitest";
import { FIELDS_BY_KIND } from "./fields";
import {
  amountsIn,
  datesIn,
  datesNearCues,
  digitRuns,
  normaliseText,
  quoteOnPage,
  quoteSupports,
} from "./quote";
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

const field = (kind: keyof typeof FIELDS_BY_KIND, key: string) => {
  const found = FIELDS_BY_KIND[kind].find((candidate) => candidate.key === key);
  if (!found) throw new Error(key);
  return found;
};

const page = (lines: string[], kind: DocumentInput["kind"] = "tax-bill"): DocumentInput => ({
  id: "p",
  kind,
  pages: [{ page: 1, lines }],
});

describe("quoteOnPage with a quote of several lines", () => {
  const columns = page([
    "Combined taxes and assessments    $4,000.00",
    "for the current tax year, all districts",
  ]);

  it("accepts the lines in reading order when each one is on the page", () => {
    const quote =
      "Combined taxes and assessments\nfor the current tax year, all districts\n$4,000.00";
    expect(quoteOnPage(quote, columns, 1)).toBe(true);
  });

  it("ignores blank quote lines and spacing", () => {
    expect(quoteOnPage("  $4,000.00  \n\n COMBINED taxes  and assessments ", columns, 1)).toBe(
      true,
    );
  });

  it("rejects the quote when one line is not on the page", () => {
    const quote = "Combined taxes and assessments\nless homestead credit\n$4,000.00";
    expect(quoteOnPage(quote, columns, 1)).toBe(false);
  });

  it("does not loosen a single line", () => {
    expect(quoteOnPage("$4,000.00 Combined taxes and assessments", columns, 1)).toBe(false);
    expect(quoteOnPage("assessments for the current tax year", columns, 1)).toBe(false);
  });

  it("still takes one run-on quote that crosses a line break", () => {
    expect(quoteOnPage("$4,000.00 for the current tax year", columns, 1)).toBe(true);
  });

  it("rejects lines that are on the page but far apart, so a label cannot borrow another amount", () => {
    const scattered = page([
      "Total payoff amount",
      "Lender notes",
      "Loan type: conventional",
      "Origination date: 2019",
      "Property: example",
      "Unpaid principal balance    $210,500.00",
    ]);
    const quote = "Total payoff amount\n$210,500.00";
    expect(quoteOnPage(quote, scattered, 1)).toBe(false);
    // The same two lines side by side are fine, in either order.
    const near = page(["Total payoff amount", "$210,500.00"]);
    expect(quoteOnPage("$210,500.00\nTotal payoff amount", near, 1)).toBe(true);
  });

  it("allows a couple of other page lines between reordered lines", () => {
    const gap = page(["Total payoff amount", "as of the good-through date", "$210,500.00"]);
    expect(quoteOnPage("$210,500.00\nTotal payoff amount", gap, 1)).toBe(true);
  });

  it("rejects a multi-line quote on a missing page", () => {
    expect(quoteOnPage("a\nb", columns, 5)).toBe(false);
  });
});

describe("quoteSupports with the page around the quote", () => {
  const payee = field("hoa-statement", "payee_name");
  const parcel = field("tax-bill", "parcel_number");
  const taxAmount = field("tax-bill", "tax_amount");
  const dueDate = field("tax-bill", "due_date");

  it("takes a cue from the lines just before the quote", () => {
    const doc = page(
      ["Make checks payable to:", "Example Management Co.", "160 Example Rd."],
      "hoa-statement",
    );
    const place = { document: doc, page: 1 };
    const quote = "Example Management Co.\n160 Example Rd.";
    expect(quoteSupports(payee, "Example Management Co.", quote)).toBe(false);
    expect(quoteSupports(payee, "Example Management Co.", quote, place)).toBe(true);
  });

  it("reads a date quoted by its pay-by words, and a bare number under its label", () => {
    expect(
      quoteSupports(dueDate, "2026-11-30", "If Postmarked By   Nov 30, 2026", {
        document: page(["If Postmarked By   Nov 30, 2026"]),
        page: 1,
      }),
    ).toBe(true);
    const doc = page(["Parcel Number", "R-5521-0077"]);
    expect(quoteSupports(parcel, "R-5521-0077", "R-5521-0077", { document: doc, page: 1 })).toBe(
      true,
    );
  });

  it("does not look further back than three non-empty lines", () => {
    const doc = page(["Amount due", "", "note one", "note two", "note three", "$6,120.45"]);
    expect(quoteSupports(taxAmount, "6120.45", "$6,120.45", { document: doc, page: 1 })).toBe(
      false,
    );
    const near = page(["Amount due", "", "note two", "note three", "$6,120.45"]);
    expect(quoteSupports(taxAmount, "6120.45", "$6,120.45", { document: near, page: 1 })).toBe(
      true,
    );
  });

  it("does not let a label above rename a line that has its own label", () => {
    const doc = page(
      ["Total payoff amount:", "Unpaid principal balance: $209,000.00"],
      "payoff-letter",
    );
    const payoff = field("payoff-letter", "payoff_amount");
    expect(
      quoteSupports(payoff, "209000.00", "Unpaid principal balance: $209,000.00", {
        document: doc,
        page: 1,
      }),
    ).toBe(false);
  });

  it("borrows nothing when the quote's first line is on the page twice or not on one line", () => {
    const twice = page(["Amount due", "$10.00", "Other", "$10.00"]);
    expect(quoteSupports(taxAmount, "10.00", "$10.00", { document: twice, page: 1 })).toBe(false);
    const split = page(["Amount due", "$10.00 and", "more"]);
    expect(quoteSupports(taxAmount, "10.00", "$10.00 and more", { document: split, page: 1 })).toBe(
      false,
    );
    expect(quoteSupports(taxAmount, "10.00", "", { document: split, page: 1 })).toBe(false);
  });

  it("fails when the cited page is missing", () => {
    const doc = page(["Amount due", "$10.00"]);
    expect(quoteSupports(taxAmount, "10.00", "$10.00", { document: doc, page: 4 })).toBe(false);
  });

  it("lets a heading name a parcel or a payee, but never prove a number or a date", () => {
    const parcelPage = page(["PARCEL INFORMATION", "x", "y", "z", "R-5521-0077"]);
    expect(
      quoteSupports(parcel, "R-5521-0077", "R-5521-0077", { document: parcelPage, page: 1 }),
    ).toBe(true);
    const shouting = page(
      ["Page 1", "a", "b", "OAK RIDGE HOMEOWNERS ASSOCIATION", "c", "d", "e", "Oak Ridge"],
      "hoa-statement",
    );
    expect(quoteSupports(payee, "Oak Ridge", "Oak Ridge", { document: shouting, page: 1 })).toBe(
      true,
    );
    const headed = page(["PROPERTY TAX BILL", "a", "b", "c", "$5,712.00"]);
    expect(quoteSupports(taxAmount, "5712.00", "$5,712.00", { document: headed, page: 1 })).toBe(
      false,
    );
    const dated = page(["PROPERTY TAX BILL", "a", "b", "c", "Dec 31, 2026"]);
    expect(quoteSupports(dueDate, "2026-12-31", "Dec 31, 2026", { document: dated, page: 1 })).toBe(
      false,
    );
  });

  it("checks a choice value against the one choice the quote shows", () => {
    const frequency = field("hoa-statement", "assessment_frequency");
    expect(quoteSupports(frequency, "annually", "Frequency: Annually")).toBe(true);
    expect(quoteSupports(frequency, "monthly", "Frequency: Annually")).toBe(false);
    expect(quoteSupports(frequency, "monthly", "billed monthly or annually")).toBe(false);
    expect(quoteSupports(frequency, "semi-annually", "Assessment billed semi-annually")).toBe(true);
    expect(quoteSupports(frequency, "annually", "Assessment billed semi-annually")).toBe(false);
  });
});

describe("datesNearCues", () => {
  const dueDate = FIELDS_BY_KIND["tax-bill"].find((f) => f.key === "due_date");
  if (!dueDate) throw new Error("due_date");

  it("collects the dates of a pay-by table", () => {
    const doc = page([
      "Amount due by payment date",
      "If Postmarked By   Nov 30, 2026   $4,000.00",
      "Dec 31, 2026   $4,040.00",
      "Mailed: Oct 1, 2026",
    ]);
    expect(
      datesNearCues(dueDate, "If Postmarked By   Nov 30, 2026", { document: doc, page: 1 }).sort(),
    ).toEqual(["2026-11-30", "2026-12-31"]);
  });

  it("counts one date once and ignores dates far from any cue", () => {
    const doc = page(["Due date: December 31, 2026", "a", "b", "c", "Jan 5, 2027"]);
    expect(datesNearCues(dueDate, "December 31, 2026", { document: doc, page: 1 })).toEqual([
      "2026-12-31",
    ]);
  });

  it("includes the dates of the quote itself", () => {
    const doc = page(["Due date: December 31, 2026"]);
    expect(
      datesNearCues(dueDate, "due Dec 1, 2026 or Dec 31, 2026", { document: doc, page: 1 }).length,
    ).toBe(2);
  });
});
