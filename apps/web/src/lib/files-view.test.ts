import { describe, expect, it } from "vitest";
import { FILES } from "./demo-data";
import {
  FILE_FILTERS,
  filterCounts,
  filterFiles,
  matchesQuery,
  nextSort,
  sortFiles,
  toFileRow,
} from "./files-view";

const maple = FILES.find((f) => f.id === "123-maple-st");

describe("matchesQuery", () => {
  it("matches address, people, lender and status, ignoring case", () => {
    expect(maple && matchesQuery(maple, "MAPLE")).toBe(true);
    expect(maple && matchesQuery(maple, "rivera")).toBe(true);
    expect(maple && matchesQuery(maple, "okafor harbor")).toBe(true);
    expect(maple && matchesQuery(maple, "needs review")).toBe(true);
  });

  it("needs every word to match", () => {
    expect(maple && matchesQuery(maple, "maple summit")).toBe(false);
  });

  it("treats an empty or blank query as everything", () => {
    expect(maple && matchesQuery(maple, "")).toBe(true);
    expect(maple && matchesQuery(maple, "   ")).toBe(true);
  });
});

describe("filterFiles", () => {
  it("filters by status group", () => {
    expect(filterFiles(FILES, "", "needs-you").map((f) => f.id)).toEqual([
      "123-maple-st",
      "48-oak-ave",
    ]);
    expect(filterFiles(FILES, "", "clear").every((f) => f.status.tone === "clear")).toBe(true);
    expect(filterFiles(FILES, "", "waiting").every((f) => f.status.tone === "waiting")).toBe(true);
  });

  it("combines a search with a filter", () => {
    expect(filterFiles(FILES, "harbor", "clear").map((f) => f.address)).toEqual(
      expect.arrayContaining(["16 Sycamore Rd"]),
    );
    expect(filterFiles(FILES, "zzzz", "all")).toEqual([]);
  });

  it("counts each group for the current search", () => {
    const counts = filterCounts(FILES, "");
    expect(counts.all).toBe(FILES.length);
    expect(counts["needs-you"] + counts.waiting + counts.clear).toBe(FILES.length);
    expect(filterCounts(FILES, "oak")).toMatchObject({
      all: 1,
      "needs-you": 1,
      waiting: 0,
      clear: 0,
    });
    expect(FILE_FILTERS.map((f) => f.id)).toEqual(["all", "needs-you", "waiting", "clear"]);
  });
});

describe("sortFiles", () => {
  it("sorts by closing date and keeps closed files at the bottom", () => {
    const sorted = sortFiles(FILES, "closes", "ascending");
    expect(sorted[0]?.address).toBe("123 Maple St");
    expect(sorted.at(-1)?.address).toBe("62 Pine Hollow");
  });

  it("reverses the open files when descending, but closed files stay last", () => {
    const sorted = sortFiles(FILES, "closes", "descending");
    expect(sorted[0]?.address).toBe("508 Lakeview Dr");
    expect(sorted.at(-1)?.address).toBe("62 Pine Hollow");
  });

  it("sorts addresses with numbers in numeric order", () => {
    const addresses = sortFiles(FILES, "address", "ascending").map((f) => f.address);
    expect(addresses.indexOf("9 Cedar Ct")).toBeLessThan(addresses.indexOf("16 Sycamore Rd"));
  });

  it("sorts by stage and does not change the input", () => {
    const before = FILES.map((f) => f.id);
    const sorted = sortFiles(FILES, "stage", "ascending");
    expect(sorted[0]?.stageIndex).toBe(0);
    expect(FILES.map((f) => f.id)).toEqual(before);
  });
});

describe("nextSort", () => {
  it("flips direction on the same column and resets on a new one", () => {
    expect(nextSort({ key: "closes", direction: "ascending" }, "closes")).toEqual({
      key: "closes",
      direction: "descending",
    });
    expect(nextSort({ key: "closes", direction: "descending" }, "closes")).toEqual({
      key: "closes",
      direction: "ascending",
    });
    expect(nextSort({ key: "closes", direction: "descending" }, "address")).toEqual({
      key: "address",
      direction: "ascending",
    });
  });
});

describe("toFileRow", () => {
  it("builds the plain fields a row needs", () => {
    expect(maple && toFileRow(maple)).toEqual({
      id: "123-maple-st",
      address: "123 Maple St",
      parties: "J. Rivera buying from P. Okafor · Harbor Mortgage",
      stage: "Chasing",
      statusTone: "review",
      statusLabel: "Needs review",
      closes: "Tue, Dec 22",
      ownerId: "dana",
    });
  });
});
