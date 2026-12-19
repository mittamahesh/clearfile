import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { reviewFlagsFor } from "./document-checks";
import type { DocumentReading } from "./state";

const accepted = (value: string) => ({
  field: "x",
  value: { value, quote: value, page: 1, status: "accepted" as const },
  candidates: [],
});

function reading(aiKind: string, fields: Record<string, string>): DocumentReading {
  return {
    documentId: "doc-1",
    fileId: "file-1",
    aiKind,
    readAt: "2026-12-18T10:00:00.000Z",
    fields: Object.fromEntries(Object.entries(fields).map(([key, v]) => [key, accepted(v)])),
    reads: [],
  } as unknown as DocumentReading;
}

describe("reviewFlagsFor with no closing date", () => {
  it("does not say a contract differs from the stand-in date", () => {
    const flags = reviewFlagsFor(
      reading("purchase-contract", { closing_date: "2027-01-29" }),
      undefined,
      UNKNOWN_CLOSING_DATE,
    );
    expect(flags).toEqual([]);
  });

  it("still says it when the file has a different real date", () => {
    const flags = reviewFlagsFor(
      reading("purchase-contract", { closing_date: "2027-01-29" }),
      undefined,
      "2027-01-08",
    );
    expect(flags.map((f) => f.code)).toEqual(["closing-date-differs"]);
    expect(flags[0]?.reason).toContain("Jan 29, 2027 but the file says Jan 8, 2027");
  });

  it("does not compare a payoff's good-through date with the stand-in date", () => {
    const payoff = reading("payoff-letter", { good_through_date: "2027-01-05" });
    expect(reviewFlagsFor(payoff, undefined, UNKNOWN_CLOSING_DATE)).toEqual([]);
    // With a real date earlier than the closing it is flagged, as before.
    expect(reviewFlagsFor(payoff, undefined, "2027-01-20").map((f) => f.code)).toEqual([
      "payoff-expires",
    ]);
  });
});
