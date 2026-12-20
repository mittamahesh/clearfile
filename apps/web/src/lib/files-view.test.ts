import { describe, expect, it } from "vitest";
import {
  FILE_FILTERS,
  filterCounts,
  filterFiles,
  matchesQuery,
  nextSort,
  sortFiles,
  toFileRow,
} from "./files-view";
import type { FileCard } from "./workspace/types";

function card(over: Partial<FileCard> & Pick<FileCard, "id" | "address">): FileCard {
  const status = over.status ?? { tone: "review" as const, label: "Needs review" };
  return {
    buyer: "J. Rivera",
    seller: "P. Okafor",
    lender: "Harbor Mortgage",
    closesOn: "2026-12-22",
    stageIndex: 3,
    status,
    // The list reads the closing brief's headline; here it says the same as the status.
    brief: {
      kind: "not-ready",
      label: status.label,
      tone: status.tone,
      detail: `Why: ${status.label}`,
      fixCount: 1,
    },
    owner: { id: "user-pat", name: "Pat Processor", role: "Processor" },
    waiting: 0,
    ...over,
  };
}

const maple = card({ id: "file-123-maple", address: "123 Maple St" });
const oak = card({
  id: "file-48-oak",
  address: "48 Oak Ave",
  buyer: "M. Patel",
  lender: "Summit Bank",
  closesOn: "2026-12-23",
  stageIndex: 4,
  status: { tone: "waiting", label: "Waiting on others" },
});
const birch = card({
  id: "file-310-birch",
  address: "310 Birch Ln",
  buyer: "Alex Chen",
  closesOn: "2027-01-08",
  stageIndex: 0,
  status: { tone: "clear", label: "On track" },
});
const done = card({
  id: "file-1-done",
  address: "1 Done Way",
  closesOn: "2026-12-01",
  stageIndex: 7,
  status: { tone: "clear", label: "Closed" },
});
const held = card({
  id: "file-9-held",
  address: "9 Held Rd",
  status: { tone: "held", label: "Held" },
});
const FILES = [maple, oak, birch, done, held];

describe("matchesQuery", () => {
  it("matches address, people, lender and status, ignoring case", () => {
    expect(matchesQuery(maple, "MAPLE")).toBe(true);
    expect(matchesQuery(maple, "rivera")).toBe(true);
    expect(matchesQuery(maple, "okafor harbor")).toBe(true);
    expect(matchesQuery(maple, "needs review")).toBe(true);
  });

  it("needs every word to match", () => {
    expect(matchesQuery(maple, "maple summit")).toBe(false);
  });

  it("treats an empty or blank query as everything", () => {
    expect(matchesQuery(maple, "")).toBe(true);
    expect(matchesQuery(maple, "   ")).toBe(true);
  });
});

describe("filterFiles", () => {
  it("filters by status group, counting held as needing you", () => {
    expect(filterFiles(FILES, "", "needs-you").map((f) => f.id)).toEqual([
      "file-123-maple",
      "file-9-held",
    ]);
    expect(filterFiles(FILES, "", "waiting").map((f) => f.id)).toEqual(["file-48-oak"]);
    expect(filterFiles(FILES, "", "clear").map((f) => f.id)).toEqual([
      "file-310-birch",
      "file-1-done",
    ]);
  });

  it("combines a search with a filter", () => {
    expect(filterFiles(FILES, "summit", "waiting").map((f) => f.address)).toEqual(["48 Oak Ave"]);
    expect(filterFiles(FILES, "zzzz", "all")).toEqual([]);
  });

  it("counts each group for the current search", () => {
    expect(filterCounts(FILES, "")).toEqual({ all: 5, "needs-you": 2, waiting: 1, clear: 2 });
    expect(filterCounts(FILES, "oak")).toEqual({ all: 1, "needs-you": 0, waiting: 1, clear: 0 });
    expect(FILE_FILTERS.map((f) => f.id)).toEqual(["all", "needs-you", "waiting", "clear"]);
  });
});

describe("sortFiles", () => {
  it("sorts by closing date, and keeps closed files at the bottom either way", () => {
    expect(sortFiles(FILES, "closes", "ascending").map((f) => f.id)).toEqual([
      "file-123-maple",
      "file-9-held",
      "file-48-oak",
      "file-310-birch",
      "file-1-done",
    ]);
    expect(sortFiles(FILES, "closes", "descending").at(-1)?.id).toBe("file-1-done");
  });

  it("sorts addresses with numbers in natural order", () => {
    expect(sortFiles(FILES, "address", "ascending").map((f) => f.address)).toEqual([
      "9 Held Rd",
      "48 Oak Ave",
      "123 Maple St",
      "310 Birch Ln",
      "1 Done Way",
    ]);
  });

  it("sorts by stage and does not change its input", () => {
    const copy = [...FILES];
    expect(sortFiles(FILES, "stage", "ascending")[0]?.id).toBe("file-310-birch");
    expect(FILES).toEqual(copy);
  });
});

describe("nextSort", () => {
  it("flips the active column and starts a new one ascending", () => {
    const now = { key: "closes", direction: "ascending" } as const;
    expect(nextSort(now, "closes")).toEqual({ key: "closes", direction: "descending" });
    expect(nextSort({ key: "closes", direction: "descending" }, "closes").direction).toBe(
      "ascending",
    );
    expect(nextSort(now, "address")).toEqual({ key: "address", direction: "ascending" });
  });
});

describe("toFileRow", () => {
  it("turns a card into plain row text", () => {
    expect(toFileRow(maple)).toEqual({
      id: "file-123-maple",
      address: "123 Maple St",
      parties: "J. Rivera buying from P. Okafor · Harbor Mortgage",
      stage: expect.any(String),
      statusTone: "review",
      statusLabel: "Needs review",
      reason: "Why: Needs review",
      closes: "Tue, Dec 22",
      owner: "Pat Processor",
    });
  });
});
