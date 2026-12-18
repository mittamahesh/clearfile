import { describe, expect, it } from "vitest";
import {
  activityRows,
  documentMeta,
  fileSubtitle,
  REQUIREMENT_CHIPS,
  requirementSummary,
} from "./file-view";
import type { RequirementRow } from "./workspace/types";

const rows: RequirementRow[] = [
  { id: "a", label: "A", state: "done" },
  { id: "b", label: "B", state: "waiting" },
  { id: "c", label: "C", state: "review" },
  { id: "d", label: "D", state: "received" },
];

describe("requirementSummary", () => {
  it("counts what is done", () => {
    expect(requirementSummary(rows)).toBe("1 of 4 done");
  });

  it("says when the checklist has not been built", () => {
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

describe("activityRows", () => {
  const entries = [
    { id: "1", at: "2026-12-16T10:00:00.000Z", actor: "Pat Processor", text: "Did a thing." },
    { id: "2", at: "2026-12-17T06:12:00.000Z", actor: "assistant", text: "Read a letter." },
  ];

  it("lists the newest first, with today's time and no name for the assistant", () => {
    const out = activityRows(entries, "2026-12-17T09:00:00.000Z");
    expect(out.map((r) => r.id)).toEqual(["2", "1"]);
    expect(out[0]).toMatchObject({ when: "Today 6:12 am", who: "" });
    expect(out[1]).toMatchObject({ when: "Dec 16", who: "Pat Processor" });
  });
});

describe("fileSubtitle and documentMeta", () => {
  it("writes the people, lender and closing day", () => {
    expect(
      fileSubtitle({
        buyer: "J. Rivera",
        seller: "P. Okafor",
        lender: "Harbor",
        closesOn: "2026-12-22",
      }),
    ).toBe("Buyer J. Rivera · Seller P. Okafor · Harbor · Closes Tue, Dec 22");
  });

  it("writes where a document came from", () => {
    expect(documentMeta(2, "payoffs@harbor.example.com", "2026-12-14")).toBe(
      "payoffs@harbor.example.com · 2 pages · Dec 14",
    );
  });
});
