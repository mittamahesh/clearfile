import { describe, expect, it } from "vitest";
import { checkAnswer, datesInOrder, moneyIn, type ValueSpec } from "./resale-verify";

const pages = [
  {
    page: 1,
    lines: [
      "Regular assessment: $250.00 per quarter",
      "Right of first refusal: [ ] Yes [X] No",
      "Policy GL-0001 Effective 01/01/2026 Expires 01/01/2027",
      "Phone: (555) 010-0142",
      "Email: Resale@Example.com",
      "Managing agent: Example Management LLC",
      "Signed December 1, 2026",
      "Fees $75.00 and $50.00",
    ],
  },
  { page: 2, lines: ["[unsure] A line a scan could not read: $90.00"] },
];
const doc = { pages };

const check = (spec: ValueSpec, value: string | null, quote: string | null, page: number | null) =>
  checkAnswer(spec, { value, quote, page }, doc);

describe("moneyIn and datesInOrder", () => {
  it("find only amounts that look like money", () => {
    expect(moneyIn("$1,250.00 and 3,000 and 12.50 but not 2026 or 75000")).toEqual([
      "1250.00",
      "3000.00",
      "12.50",
    ]);
  });

  it("finds dates in the order printed, once each", () => {
    expect(
      datesInOrder("From 01/01/2026 to 2027-01-01, again 1/1/2026, signed March 3rd, 2026"),
    ).toEqual(["2026-01-01", "2027-01-01", "2026-03-03"]);
  });
});

describe("checkAnswer", () => {
  it("verifies a money value the quote proves exactly", () => {
    const result = check(
      { type: "money" },
      "$250.00",
      "Regular assessment: $250.00 per quarter",
      1,
    );
    expect(result).toMatchObject({
      value: "250.00",
      verified: true,
      problem: null,
      fromScan: false,
    });
  });

  it("refuses a money value when the quote shows two amounts", () => {
    expect(check({ type: "money" }, "75.00", "Fees $75.00 and $50.00", 1).verified).toBe(false);
  });

  it("refuses a value that is not the shape asked for", () => {
    expect(
      check({ type: "money" }, "a lot", "Regular assessment: $250.00 per quarter", 1),
    ).toMatchObject({
      verified: false,
      value: "a lot",
    });
  });

  it("refuses an answer with no quote or page", () => {
    expect(check({ type: "money" }, "250.00", null, null).problem).toBe(
      "no quote or page was given",
    );
  });

  it("refuses a quote that is not on the cited page", () => {
    expect(
      check({ type: "money" }, "250.00", "Regular assessment: $250.00 per month", 1).problem,
    ).toBe("the quote is not on the cited page");
    expect(
      check({ type: "money" }, "250.00", "Regular assessment: $250.00 per quarter", 2).problem,
    ).toBe("the quote is not on the cited page");
  });

  it("refuses a quote on a line a scan could not read", () => {
    const result = check(
      { type: "money" },
      "90.00",
      "[unsure] A line a scan could not read: $90.00",
      2,
    );
    expect(result.verified).toBe(false);
  });

  it("refuses a quote that does not show what the value is for", () => {
    const spec: ValueSpec = { type: "money", cues: [/special/i] };
    expect(check(spec, "250.00", "Regular assessment: $250.00 per quarter", 1).problem).toBe(
      "the quote does not show what this value is for",
    );
  });

  it("reads a how-often value from the quote", () => {
    const ok = check({ type: "period" }, "Quarterly", "Regular assessment: $250.00 per quarter", 1);
    expect(ok).toMatchObject({ value: "quarterly", verified: true });
    expect(
      check({ type: "period" }, "monthly", "Regular assessment: $250.00 per quarter", 1).verified,
    ).toBe(false);
    expect(
      check({ type: "period" }, "fortnightly", "Regular assessment: $250.00 per quarter", 1)
        .verified,
    ).toBe(false);
  });

  it("reads a checkbox only from the quote, never from the model's opinion", () => {
    const quote = "Right of first refusal: [ ] Yes [X] No";
    expect(check({ type: "yes-no" }, "no", quote, 1).verified).toBe(true);
    expect(check({ type: "yes-no" }, "yes", quote, 1).problem).toBe(
      "the checked box is not clear in the quote",
    );
    expect(check({ type: "yes-no" }, "maybe", quote, 1).verified).toBe(false);
  });

  it("proves a date when the quote shows only that date, given as an ISO date", () => {
    expect(check({ type: "date" }, "2026-12-01", "Signed December 1, 2026", 1)).toMatchObject({
      value: "2026-12-01",
      verified: true,
    });
    expect(check({ type: "date" }, "2026-12-02", "Signed December 1, 2026", 1).verified).toBe(
      false,
    );
    expect(check({ type: "date" }, "December 1, 2026", "Signed December 1, 2026", 1).verified).toBe(
      false,
    );
  });

  it("proves a policy period date only by its place", () => {
    const quote = "Policy GL-0001 Effective 01/01/2026 Expires 01/01/2027";
    expect(check({ type: "date", datePlace: "first" }, "2026-01-01", quote, 1).verified).toBe(true);
    expect(check({ type: "date", datePlace: "second" }, "2027-01-01", quote, 1).verified).toBe(
      true,
    );
    expect(check({ type: "date", datePlace: "second" }, "2026-01-01", quote, 1).verified).toBe(
      false,
    );
    expect(check({ type: "date" }, "2026-01-01", quote, 1).verified).toBe(false);
  });

  it("checks emails, phone numbers and text against the quote", () => {
    expect(
      check({ type: "email" }, "RESALE@example.com", "Email: Resale@Example.com", 1),
    ).toMatchObject({
      value: "resale@example.com",
      verified: true,
    });
    expect(check({ type: "email" }, "not-an-email", "Email: Resale@Example.com", 1).verified).toBe(
      false,
    );
    expect(check({ type: "phone" }, "555 010 0142", "Phone: (555) 010-0142", 1).verified).toBe(
      true,
    );
    expect(check({ type: "phone" }, "555 010", "Phone: (555) 010-0142", 1).verified).toBe(false);
    expect(check({ type: "phone" }, "(555) 010-9999", "Phone: (555) 010-0142", 1).verified).toBe(
      false,
    );
    expect(
      check({ type: "text" }, "example management llc", "Managing agent: Example Management LLC", 1)
        .verified,
    ).toBe(true);
    expect(
      check({ type: "text" }, "Someone Else", "Managing agent: Example Management LLC", 1).verified,
    ).toBe(false);
  });

  it("marks a value quoted from a scanned page", () => {
    const scanned = {
      pages: [{ page: 1, lines: ["Fee $90.00"], source: "scan" as const }],
    };
    const result = checkAnswer(
      { type: "money" },
      { value: "90.00", quote: "Fee $90.00", page: 1 },
      scanned,
    );
    expect(result.fromScan).toBe(true);
  });
});
