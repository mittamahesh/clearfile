import { describe, expect, it } from "vitest";
import { applyCrossChecks } from "./cross-checks";
import { FIELDS_BY_KIND } from "./fields";
import { quoteSupports } from "./quote";
import type { DocumentInput, ExtractedValue } from "./types";

// An owner printed over two lines, and values with the years as column headings, in the layouts of
// real assessor records, recreated with invented names and numbers.

function proves(key: string, value: string, quote: string, lines: string[]): boolean {
  const def = FIELDS_BY_KIND["assessor-record"].find((one) => one.key === key);
  if (!def) throw new Error(key);
  const document: DocumentInput = { id: "t", kind: "assessor-record", pages: [{ page: 1, lines }] };
  return quoteSupports(def, value, quote, { document, page: 1 });
}

const WIDE = " ".repeat(30);

describe("owner printed over two lines", () => {
  const owner = (value: string, quote: string, lines: string[]) =>
    proves("owner_name", value, quote, lines);
  const block = ["SOME FAMILY LIVING TRUST", `Owner(S):${WIDE}PERSON NAME TR`];
  const page = ["EXAMPLE COUNTY PROPERTY APPRAISER", "Parcel ID: 00-00-00-0000", ...block];

  it("reads both lines as one owner, in either order of names", () => {
    expect(owner("SOME FAMILY LIVING TRUST PERSON NAME TR", block.join("\n"), page)).toBe(true);
    expect(owner("SOME FAMILY LIVING TRUST, PERSON NAME TR", block.join("\n"), page)).toBe(true);
    expect(owner("PERSON NAME TR and SOME FAMILY LIVING TRUST", block.join("\n"), page)).toBe(true);
  });

  it("holds a value that leaves out a name or adds one", () => {
    expect(owner("PERSON NAME TR", block.join("\n"), page)).toBe(false);
    expect(owner("SOME FAMILY LIVING TRUST", block.join("\n"), page)).toBe(false);
    expect(owner("SOME FAMILY LIVING TRUST PERSON NAME TR JR", block.join("\n"), page)).toBe(false);
    expect(owner("SOME OTHER LIVING TRUST PERSON NAME TR", block.join("\n"), page)).toBe(false);
  });

  it("holds when anything is between the lines, or the line above is not only a name", () => {
    const between = [block[0] as string, "Mailing address: 1 Test Way", block[1] as string];
    expect(owner("SOME FAMILY LIVING TRUST PERSON NAME TR", block.join("\n"), between)).toBe(false);
    for (const above of [
      "Parcel ID: 00-00-00-0000",
      "OWNER INFORMATION",
      "PROPERTY RECORD",
      "100 TEST LANE",
      `SOME FAMILY${WIDE}LIVING TRUST`,
    ]) {
      const lines = ["EXAMPLE COUNTY", above, `Owner(S):${WIDE}PERSON NAME TR`];
      const quote = `${above}\nOwner(S):${WIDE}PERSON NAME TR`;
      expect(owner(`${above} PERSON NAME TR`, quote, lines), above).toBe(false);
    }
  });

  it("holds a block of three names, a label with more cells, and a quote of the label line alone with two names", () => {
    const three = ["ANOTHER NAME", ...block];
    expect(owner("SOME FAMILY LIVING TRUST PERSON NAME TR", block.join("\n"), three)).toBe(false);
    const cells = ["SOME FAMILY LIVING TRUST", `Owner(S):${WIDE}PERSON NAME TR${WIDE}Share: 50%`];
    expect(owner("SOME FAMILY LIVING TRUST PERSON NAME TR", cells.join("\n"), cells)).toBe(false);
    const below = [...block, "100 TEST LANE"];
    expect(owner("PERSON NAME TR 100 TEST LANE", `${block[1]}\n100 TEST LANE`, below)).toBe(false);
  });

  it("still reads an owner on one line", () => {
    const one = ["Owner: Sample Family Trust"];
    expect(owner("Sample Family Trust", one[0] as string, one)).toBe(true);
    expect(owner("Other Trust", one[0] as string, one)).toBe(false);
  });
});

describe("values with the years as column headings", () => {
  const heads = `Values${WIDE}2026${WIDE}2025${WIDE}2024`;
  const market = `Market Value${WIDE}$412,000${WIDE}$398,000${WIDE}$371,000`;
  const assessed = `Assessed Value${WIDE}$395,000${WIDE}$380,000${WIDE}$371,000`;
  const taxable = `Taxable Value${WIDE}$380,000${WIDE}$365,000${WIDE}$356,000`;
  const page = [
    "EXAMPLE COUNTY PROPERTY APPRAISER",
    "Current tax year: 2026",
    heads,
    market,
    assessed,
    taxable,
  ];
  const value = (key: string, amount: string, quote: string, lines: string[] = page) =>
    proves(key, amount, quote, lines);

  it("reads the row under the line of years as a quote of two lines", () => {
    expect(value("market_value_current_year", "412000.00", `${heads}\n${market}`)).toBe(true);
    expect(value("taxable_value_current_year", "380000.00", `${heads}\n${taxable}`)).toBe(true);
  });

  it("holds the wrong row, a row alone, a third line and a row of another table", () => {
    expect(value("market_value_current_year", "412000.00", `${heads}\n${assessed}`)).toBe(false);
    expect(value("market_value_current_year", "380000.00", `${heads}\n${taxable}`)).toBe(false);
    expect(value("market_value_current_year", "412000.00", market)).toBe(false);
    expect(
      value("market_value_current_year", "412000.00", `${heads}\n${market}\n${assessed}`),
    ).toBe(false);
    expect(value("market_value_current_year", "999.00", `${heads}\n${market}`)).toBe(false);
    const second = [...page, `Values${WIDE}2024${WIDE}2023`, `Market Value${WIDE}$1${WIDE}$2`];
    expect(value("market_value_current_year", "412000.00", `${heads}\n${market}`, second)).toBe(
      true,
    );
    expect(value("market_value_current_year", "412000.00", `${second[6]}\n${market}`, second)).toBe(
      false,
    );
  });

  it("holds a table with two rows of the same label, or one that is not all amounts", () => {
    const twice = [...page, `Taxable Value${WIDE}$1${WIDE}$2${WIDE}$3`];
    expect(value("taxable_value_current_year", "380000.00", `${heads}\n${taxable}`, twice)).toBe(
      false,
    );
    const gap = `Market Value${WIDE}$412,000${WIDE}N/A${WIDE}$371,000`;
    expect(value("market_value_current_year", "412000.00", `${heads}\n${gap}`, [heads, gap])).toBe(
      false,
    );
    const short = `Market Value${WIDE}$412,000${WIDE}$398,000`;
    expect(
      value("market_value_current_year", "412000.00", `${heads}\n${short}`, [heads, short]),
    ).toBe(false);
    const label = `School Market Value${WIDE}$412,000${WIDE}$398,000${WIDE}$371,000`;
    expect(
      value("market_value_current_year", "412000.00", `${heads}\n${label}`, [heads, label]),
    ).toBe(false);
  });

  describe("and which year is the current one", () => {
    const held = (key: string, quote: string, amount: string): ExtractedValue => ({
      field: key,
      value: amount,
      quote,
      page: 1,
      status: "accepted",
      candidates: [],
      reason: "ok",
    });
    const year = (y: string | null): ExtractedValue => ({
      ...held("current_tax_year", `Current tax year: ${y}`, y ?? ""),
      value: y,
      status: y === null ? "unknown" : "accepted",
    });
    const check = (y: string | null, amount: string) =>
      applyCrossChecks("assessor-record", {
        current_tax_year: year(y),
        market_value_current_year: held("market_value_current_year", `${heads}\n${market}`, amount),
      }).market_value_current_year;

    it("keeps the value under the current year's column", () => {
      expect(check("2026", "412000.00")?.status).toBe("accepted");
      expect(check("2025", "398000.00")?.status).toBe("accepted");
    });

    it("holds a value from another year's column, and any value when the year is unknown", () => {
      const prior = check("2026", "398000.00");
      expect(prior?.status).toBe("needs-human");
      expect(prior?.value).toBeNull();
      expect(prior?.reason).toContain("current tax year 2026");
      expect(check("2023", "412000.00")?.status).toBe("needs-human");
      expect(check(null, "412000.00")?.status).toBe("needs-human");
    });
  });
});
