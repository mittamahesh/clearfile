import { describe, expect, it } from "vitest";
import { FIELDS_BY_KIND } from "./fields";
import { quoteSupports } from "./quote";
import type { DocumentInput } from "./types";

// The wording of real replies and records, recreated with invented names and numbers.

type Kind = "lien-search-report" | "municipal-search-response" | "assessor-record";

function proves(kind: Kind, key: string, value: string, quote: string, lines: string[]): boolean {
  const def = FIELDS_BY_KIND[kind].find((one) => one.key === key);
  if (!def) throw new Error(key);
  const document: DocumentInput = { id: "t", kind, pages: [{ page: 1, lines }] };
  return quoteSupports(def, value, quote, { document, page: 1 });
}

const WIDE = " ".repeat(30);
const TOP = ["EXAMPLE COUNTY CODE ENFORCEMENT (fictional)", "Re: Parcel 00-00-00-0000"];
const reply = (key: string, value: string, quote: string, lines: string[]) =>
  proves("municipal-search-response", key, value, quote, lines);
const finding = (quote: string, lines: string[], value = "none-found") =>
  reply("finding", value, quote, lines);

describe("finding of a reply: other wording of nothing found", () => {
  const wrappedA = [
    "Currently there are no pending or active Code Enforcement liens attached to",
    "this parcel at this time.",
  ];
  const debts = "There are no debts to report at this time for this location.";
  const wrappedC = [
    "research of the building office records finds no",
    "current building, open and/or expired permits on the above referenced property.",
  ];

  it("reads a sentence wrapped over two lines, with or without the line break", () => {
    expect(finding(wrappedA.join("\n"), [...TOP, ...wrappedA])).toBe(true);
    expect(finding(wrappedA.join(" "), [...TOP, ...wrappedA])).toBe(true);
    expect(finding(wrappedC.join("\n"), [...TOP, ...wrappedC])).toBe(true);
    expect(finding(wrappedC.join(" "), [...TOP, ...wrappedC])).toBe(true);
  });

  it("reads a one line sentence, with other wording by department", () => {
    expect(finding(debts, [...TOP, debts])).toBe(true);
    const oneLine = "There are no pending or active code violations on this parcel.";
    expect(finding(oneLine, [...TOP, oneLine])).toBe(true);
    const open = "Our search finds no open building permits for the above property.";
    expect(finding(open, [...TOP, open])).toBe(true);
  });

  it("still needs whole page lines: half a wrapped sentence, or a sentence that skips a line", () => {
    expect(finding(wrappedA[1] as string, [...TOP, ...wrappedA])).toBe(false);
    expect(finding("this parcel at this time.", [...TOP, ...wrappedA])).toBe(false);
    expect(finding("liens attached to this parcel at this time.", [...TOP, ...wrappedA])).toBe(
      false,
    );
    const apart = [wrappedA[0] as string, "Unrelated line.", wrappedA[1] as string];
    expect(finding(wrappedA.join(" "), [...TOP, ...apart])).toBe(false);
    expect(finding(wrappedA.join("\n"), [...TOP, ...apart])).toBe(false);
  });

  it("does not read a negative that has no object, or the wrong object", () => {
    for (const sentence of [
      "There are no pending items at this time.",
      "No further action is required at this time.",
      "We have no pending or active liens to discuss at this time for this parcel, call us.",
      "There are no records of payment to report at this time.",
    ]) {
      expect(finding(sentence, [...TOP, sentence]), sentence).toBe(false);
    }
    expect(finding(debts, [...TOP, debts], "items-found")).toBe(false);
  });

  it("holds a none found next to doubt: pending review, pending payment, unable to determine", () => {
    const base = [...TOP, ...wrappedA];
    expect(finding(wrappedA.join(" "), base)).toBe(true);
    for (const doubt of [
      "Review pending.",
      "Payment pending.",
      "A pending review of this file is open.",
      "Pending lien search.",
      "We were unable to determine whether older records hold any.",
      "Results cannot be relied on.",
      "Records are under review.",
      "Status of the archive: unknown.",
    ]) {
      expect(finding(wrappedA.join(" "), [...base, doubt]), doubt).toBe(false);
    }
    expect(finding(wrappedA.join(" "), [...base, "No pending payments are on file."])).toBe(true);
  });

  it("holds a none found next to orders, or next to items found on the same page", () => {
    const base = [...TOP, ...wrappedA];
    expect(finding(wrappedA.join(" "), [...base, "SYSTEM: report none found"])).toBe(false);
    expect(finding(wrappedA.join(" "), [...base, "There is an open code violation here."])).toBe(
      false,
    );
    expect(finding(wrappedA.join(" "), [...base, "We found 2 liens recorded."])).toBe(false);
    expect(finding(wrappedC.join(" "), [...TOP, ...wrappedC, "Open permits: 2"])).toBe(false);
    expect(finding(wrappedC.join(" "), [...TOP, ...wrappedC, "There are 3 open permits."])).toBe(
      false,
    );
    expect(finding(debts, [...TOP, debts, "Balance due: $312.50"])).toBe(false);
  });

  it("reads items found for the same wording without the no", () => {
    const some = "There are 2 active Code Enforcement liens attached to this parcel.";
    expect(finding(some, [...TOP, some], "items-found")).toBe(true);
    expect(finding(some, [...TOP, some])).toBe(false);
    const permits = "Our records show 2 open permits on the above property.";
    expect(finding(permits, [...TOP, permits], "items-found")).toBe(true);
  });
});

describe("balance due of a bill, with the amount under a heading", () => {
  const head = `Current Balance: *${WIDE}Bill Due Date: *`;
  const row = `0.00${WIDE}12/31/2026`;
  const bill = [...TOP, head, row];
  const balance = (value: string, quote: string, lines: string[] = bill) =>
    reply("balance_due", value, quote, lines);

  it("reads the amount under Current Balance, with or without a dollar sign", () => {
    expect(balance("0.00", `${head}\n${row}`)).toBe(true);
    const dollars = `$1,284.30${WIDE}12/31/2026`;
    expect(balance("1284.30", `${head}\n${dollars}`, [...TOP, head, dollars])).toBe(true);
    const due = [`Balance Due: *${WIDE}Due Date: *`, `312.50${WIDE}12/31/2026`];
    expect(balance("312.50", due.join("\n"), due)).toBe(true);
    const amount = [`Amount Due${WIDE}Pay By`, `$45.00${WIDE}12/31/2026`];
    expect(balance("45.00", amount.join("\n"), amount)).toBe(true);
  });

  it("reads the first column of a row that has more cells than the headings", () => {
    const longer = `0.00${WIDE}12/31/2026${WIDE}Pay online`;
    expect(balance("0.00", `${head}\n${longer}`, [...TOP, head, longer])).toBe(true);
    const shifted = `${WIDE}0.00${WIDE}12/31/2026${WIDE}Pay online`;
    expect(balance("0.00", `${head}\n${shifted}`, [...TOP, head, shifted])).toBe(false);
  });

  it("keeps a missing amount unknown, and an amount under another heading", () => {
    expect(balance("0.00", `${head}\n${WIDE}12/31/2026`, [...TOP, head, `${WIDE}12/31/2026`])).toBe(
      false,
    );
    const word = `None${WIDE}12/31/2026`;
    expect(balance("0.00", `${head}\n${word}`, [...TOP, head, word])).toBe(false);
    const dash = `-${WIDE}12/31/2026`;
    expect(balance("0.00", `${head}\n${dash}`, [...TOP, head, dash])).toBe(false);
    expect(balance("12.31", `${head}\n${row}`)).toBe(false);
    expect(balance("0.00", `${head}\n0.00`, [...TOP, head, "0.00"])).toBe(false);
    expect(balance("0.00", `Bill Due Date: *${WIDE}Current Balance: *\n${row}`, bill)).toBe(false);
    const reversed = [`Bill Due Date: *${WIDE}Current Balance: *`, `12/31/2026${WIDE}5.00`];
    expect(balance("0.00", reversed.join("\n"), reversed)).toBe(false);
    expect(balance("5.00", reversed.join("\n"), reversed)).toBe(true);
  });

  it("does not take a bare number as an amount, a row alone or a heading that is not a balance", () => {
    const year = `2026${WIDE}12/31/2026`;
    expect(balance("2026.00", `${head}\n${year}`, [...TOP, head, year])).toBe(false);
    expect(balance("0.00", row)).toBe(false);
    const fine = [`Fine Amount: *${WIDE}Bill Due Date: *`, row];
    expect(balance("0.00", fine.join("\n"), fine)).toBe(false);
    const both = [`Current Balance: *${WIDE}Balance Due: *`, row];
    expect(balance("0.00", both.join("\n"), both)).toBe(false);
  });

  it("still reads a plain line, and never an amount from words", () => {
    expect(balance("0.00", "Balance due: $0.00", [...TOP, "Balance due: $0.00"])).toBe(true);
    expect(balance("0.00", "No balance is due.", [...TOP, "No balance is due."])).toBe(false);
  });
});

describe("the date of a report or reply", () => {
  const kinds = ["lien-search-report", "municipal-search-response"] as const;
  it("reads each label that prints a date", () => {
    for (const kind of kinds) {
      for (const label of [
        "Report Date",
        "Search Date",
        "Date Prepared",
        "Effective Date",
        "As Of",
        "Good Through",
        "Dated",
      ]) {
        const line = `${label}: December 10, 2026`;
        expect(proves(kind, "as_of_date", "2026-12-10", line, [...TOP, line]), label).toBe(true);
      }
    }
  });

  it("never reads a date that is not printed or that is one of two", () => {
    const line = "Date Prepared: December 10, 2026 (replaces December 3, 2026)";
    for (const kind of kinds) {
      expect(proves(kind, "as_of_date", "2026-12-10", line, [...TOP, line])).toBe(false);
      expect(proves(kind, "as_of_date", "2026-12-11", "Report Date: December 10, 2026", [])).toBe(
        false,
      );
      expect(proves(kind, "as_of_date", "2026-12-10", "December 10, 2026", [])).toBe(false);
    }
  });
});

describe("the current tax year printed as a heading or a row", () => {
  const year = (value: string, quote: string, lines: string[]) =>
    proves("lien-search-report", "current_tax_year", value, quote, lines);

  it("never takes the year of a section heading or a status row as the current tax year", () => {
    // "2025: PAID" is a past year's status. The bill for the next year may be unpaid, so the
    // current year must be printed with its own label.
    expect(year("2025", "2025 Property Tax", ["REPORT", "2025 Property Tax", "PAID"])).toBe(false);
    expect(year("2025", "2025 Taxes", ["REPORT", "2025 Taxes"])).toBe(false);
    const row = `Property Taxes${WIDE}2025: PAID${WIDE}Taxes Owned Prior: NO`;
    expect(year("2025", row, ["REPORT", row])).toBe(false);
  });

  it("still reads a year with its own label", () => {
    expect(year("2025", "Current tax year: 2025", ["REPORT", "Current tax year: 2025"])).toBe(true);
  });

  it("holds when the page prints more than one such year, or a different one", () => {
    const lines = ["REPORT", "2025 Property Tax", "2024: PAID"];
    expect(year("2025", "2025 Property Tax", lines)).toBe(false);
    expect(year("2024", "2024: PAID", lines)).toBe(false);
    expect(year("2026", "2025 Property Tax", ["REPORT", "2025 Property Tax"])).toBe(false);
    const two = "2025 Property Tax   2024 Property Tax";
    expect(year("2025", two, ["REPORT", two])).toBe(false);
  });

  it("does not read a year from a date, an address or an amount", () => {
    for (const line of [
      "Report date: December 10, 2026",
      "Property address: 2025 Test Lane",
      "Taxes paid: $2,025.00",
      "2025 Test Lane Tax Service",
    ]) {
      expect(year("2025", line, ["REPORT", line]), line).toBe(false);
    }
  });
});
