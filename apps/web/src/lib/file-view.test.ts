import { describe, expect, it } from "vitest";
import { FILES, fileById } from "./demo-data";
import {
  activityRows,
  documentMeta,
  fileSubtitle,
  payoffVariance,
  payoffWarning,
  REQUIREMENT_CHIPS,
  readsLabel,
  requirementSummary,
} from "./file-view";

const maple = fileById("123-maple-st");
const review = maple?.review;

describe("payoff review", () => {
  it("works out the variance in whole cents, not the AI", () => {
    expect(review && payoffVariance(review)).toBe(190_018);
  });

  it("warns about the amount and the expiry, in the prototype's words", () => {
    expect(review && payoffWarning(review, "2026-12-22")).toBe(
      "The amount is $1,900.18 above the estimate, and the letter expires Dec 21, a day before closing.",
    );
  });

  it("warns only about expiry when the amount matches", () => {
    const same = review && { ...review, estimateCents: review.totalCents };
    expect(same && payoffWarning(same, "2026-12-22")).toBe(
      "The letter expires Dec 21, a day before closing.",
    );
    expect(same && payoffWarning(same, "2026-12-26")).toBe(
      "The letter expires Dec 21, 5 days before closing.",
    );
  });

  it("warns when the amount is below the estimate", () => {
    const lower = review && {
      ...review,
      estimateCents: review.totalCents + 5_000,
      goodThrough: "2026-12-30",
    };
    expect(lower && payoffWarning(lower, "2026-12-22")).toBe(
      "The amount is $50.00 below the estimate.",
    );
  });

  it("says nothing when everything lines up", () => {
    const fine = review && {
      ...review,
      estimateCents: review.totalCents,
      goodThrough: "2026-12-22",
    };
    expect(fine && payoffWarning(fine, "2026-12-22")).toBeNull();
  });
});

describe("requirementSummary", () => {
  it("counts finished items", () => {
    expect(maple && requirementSummary(maple.requirements)).toBe("2 of 6 done");
  });

  it("explains an empty checklist", () => {
    expect(requirementSummary([])).toBe("Checklist builds when you start the file");
  });

  it("has a chip for every state", () => {
    expect(Object.keys(REQUIREMENT_CHIPS).sort()).toEqual([
      "done",
      "received",
      "review",
      "waiting",
    ]);
  });
});

describe("readsLabel", () => {
  it("is clear when every read agrees and a review when they do not", () => {
    expect(readsLabel({ agree: 3, of: 3 })).toEqual({ label: "3 of 3 reads agree", tone: "clear" });
    expect(readsLabel({ agree: 2, of: 3 })).toEqual({ label: "2 of 3 agree", tone: "review" });
  });
});

describe("activityRows", () => {
  const rows = maple ? activityRows(maple.activity, "2026-12-17T08:30") : [];

  it("lists newest first with today's times and earlier dates", () => {
    expect(rows.map((r) => r.when)).toEqual(["Today 6:12 am", "Today 6:03 am", "Dec 16", "Dec 12"]);
  });

  it("names people but not the assistant", () => {
    expect(rows[0]?.who).toBe("");
    expect(rows[2]?.who).toBe("Dana Kim");
  });
});

describe("headers", () => {
  it("writes the subtitle for a financed and a cash file", () => {
    expect(maple && fileSubtitle(maple)).toBe(
      "Buyer J. Rivera · Seller P. Okafor · Harbor Mortgage · Closes Tue, Dec 22",
    );
    const cedar = fileById("9-cedar-ct");
    expect(cedar && fileSubtitle(cedar)).toContain("Cash purchase");
  });

  it("describes a document", () => {
    expect(documentMeta(3, "First Bank", "2026-12-17")).toBe("First Bank · 3 pages · Dec 17");
    expect(documentMeta(1, "County", "2026-12-09")).toBe("County · 1 page · Dec 9");
  });

  it("keeps the demo files complete enough to render", () => {
    for (const file of FILES) {
      expect(file.documents.length).toBeGreaterThan(0);
      expect(file.activity.length).toBeGreaterThan(0);
    }
  });
});
