import { describe, expect, it } from "vitest";
import { findDuplicates } from "./resale-duplicates";

const page = (name: string) => [`${name} one`, `${name} two`, `${name} three`, `${name} four`];

describe("findDuplicates", () => {
  it("finds a run of pages that repeats earlier pages", () => {
    const a = page("alpha");
    const b = page("beta");
    expect(findDuplicates([a, b, page("gamma"), a, b])).toEqual([
      { from: 4, to: 5, ofFrom: 1, ofTo: 2 },
    ]);
  });

  it("matches pages that differ only in case, spacing or one line in ten", () => {
    const long = Array.from({ length: 20 }, (_, i) => `Line number ${i}`);
    const changed = long.map((line, i) =>
      i === 3 ? "A different line" : line.toUpperCase().replace(" ", "   "),
    );
    expect(findDuplicates([long, changed])).toEqual([{ from: 2, to: 2, ofFrom: 1, ofTo: 1 }]);
  });

  it("does not match different pages, short pages or blank pages", () => {
    expect(findDuplicates([page("a"), page("b")])).toEqual([]);
    expect(findDuplicates([["Cover"], ["Cover"], [], []])).toEqual([]);
    expect(findDuplicates([])).toEqual([]);
  });

  it("reports two separate runs separately", () => {
    const [a, b, c] = [page("a"), page("b"), page("c")];
    expect(findDuplicates([a, b, c, a, page("d"), c])).toEqual([
      { from: 4, to: 4, ofFrom: 1, ofTo: 1 },
      { from: 6, to: 6, ofFrom: 3, ofTo: 3 },
    ]);
  });
});
