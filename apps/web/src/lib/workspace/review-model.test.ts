import { createDemoRuntime } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import { readSampleContract, resolveFieldValue } from "./commands";
import { intakeFiles, intakeModel } from "./intake-model";
import { buildReviewModel, displayValue, reviewHeadline } from "./review-model";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

describe("displayValue", () => {
  it("shows money, dates, routing and account numbers the way a person reads them", () => {
    expect(displayValue("money", "212400.18")).toBe("$212,400.18");
    expect(displayValue("money", "not money")).toBe("not money");
    expect(displayValue("date", "2026-12-21")).toBe("Dec 21, 2026");
    expect(displayValue("date", "sometime")).toBe("sometime");
    expect(displayValue("routing", "021000021")).toBe("•••••0021");
    expect(displayValue("last4", "9082")).toBe("•••• 9082");
    expect(displayValue("text", "HM-0048213")).toBe("HM-0048213");
  });
});

describe("buildReviewModel for the Maple payoff letter", () => {
  it("is null for a document that is not on any file", () => {
    expect(buildReviewModel(rt.ctx, "doc-nope")).toBeNull();
  });

  it("gives every field a status, a masked value and the quote it came from", () => {
    const model = buildReviewModel(rt.ctx, "doc-payoff-maple");
    expect(model?.title).toBe("Payoff letter");
    expect(model?.pages).toHaveLength(2);
    expect(model?.counts).toEqual({ accepted: 7, needsPerson: 0 });
    const amount = model?.fields.find((f) => f.key === "payoff_amount");
    expect(amount).toMatchObject({
      status: "accepted",
      display: "$212,400.18",
      chip: { tone: "clear", label: "Accepted" },
      reads: { agree: 3, of: 3 },
      focusIsGuess: false,
    });
    expect(amount?.focus?.quote).toMatch(/212,400\.18/);
    expect(amount?.detail).toMatch(/^Page \d: /);
    expect(model?.fields.find((f) => f.key === "routing_number")?.display).toBe("•••••2461");
    expect(model?.fields.find((f) => f.key === "account_last_four")?.display).toBe("•••• 9082");
  });

  it("shows the $1,900.18 gap against the estimate and the per diem expiry", () => {
    const payoff = buildReviewModel(rt.ctx, "doc-payoff-maple")?.payoff;
    expect(payoff).toMatchObject({
      quoted: "$212,400.18",
      estimate: "$210,500.00",
      gap: "$1,900.18",
      gapDirection: "above",
      perDiem: "$38.42",
      goodThrough: "Dec 21, 2026",
      closing: "Dec 22, 2026",
      extraDays: 1,
      extraInterest: "$38.42",
      totalAtClosing: "$212,438.60",
      expiresBeforeClosing: true,
    });
    expect(payoff?.warning).toBe(
      "The amount is $1,900.18 above the estimate, and the letter expires Dec 21, 2026, a day before closing.",
    );
  });

  it("carries the two open flags and a plain headline", () => {
    const model = buildReviewModel(rt.ctx, "doc-payoff-maple");
    expect(model?.flags.map((f) => f.open)).toEqual([true, true]);
    expect(model && reviewHeadline(model)).toBe("7 of 7 values accepted · 2 checks");
  });

  it("says a document has not been read, with no invented fields", () => {
    const model = buildReviewModel(rt.ctx, "doc-wire-maple-original");
    expect(model).toMatchObject({ read: false, fields: [], payoff: null });
    expect(model && reviewHeadline(model)).toBe("Not read yet");
  });
});

describe("the Birch contract, where the reads cannot settle the closing date", () => {
  it("leaves it unknown, never zero, and offers the two printed dates as choices", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    await readSampleContract(other, other.actAs("processor"));
    const model = buildReviewModel(other.ctx, "doc-contract-birch");
    const closing = model?.fields.find((f) => f.key === "closing_date");
    expect(closing).toMatchObject({
      status: "unknown",
      display: "Unknown",
      value: null,
      chip: { tone: "held", label: "Unknown" },
      resolvable: true,
      focusIsGuess: true,
      candidates: [],
      reads: { agree: 0, of: 3 },
    });
    expect(closing?.focus?.page).toBe(2);
    expect(closing?.suggestions.map((s) => s.label)).toEqual(["Jan 8, 2027", "Jan 11, 2027"]);
    expect(model && reviewHeadline(model)).toBe("6 of 7 values accepted · 1 for a person");
  });

  it("builds the intake screen's model and lists what is left to choose", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    expect(intakeFiles(other.ctx).map((f) => f.id)).toEqual(["file-310-birch"]);
    expect(intakeModel(other.ctx, "file-310-birch")).toBeNull();
    const pat = other.actAs("processor");
    await readSampleContract(other, pat);
    const before = intakeModel(other.ctx, "file-310-birch");
    expect(before).toMatchObject({
      file: { id: "file-310-birch", address: "310 Birch Ln", closesOn: "2027-01-08" },
      unresolved: ["Closing date"],
    });
    expect(before?.requirementsCount).toBeGreaterThan(0);
    await resolveFieldValue(other, pat, {
      documentId: "doc-contract-birch",
      field: "closing_date",
      value: "2027-01-11",
      note: "Lender confirmed the later date",
    });
    expect(intakeModel(other.ctx, "file-310-birch")?.unresolved).toEqual([]);
    expect(intakeModel(other.ctx, "file-123-maple")).toBeNull();
    expect(intakeModel(other.ctx, "file-ghost")).toBeNull();
  });
});
