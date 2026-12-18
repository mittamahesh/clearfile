import { describe, expect, it } from "vitest";
import { buildLines, COLUMN_SEPARATOR, type PositionedText } from "./lines";

const item = (
  str: string,
  x: number,
  y: number,
  width = str.length * 6,
  height = 12,
): PositionedText => ({
  str,
  x,
  y,
  width,
  height,
});

describe("buildLines", () => {
  it("returns nothing for no items", () => {
    expect(buildLines([])).toEqual([]);
  });

  it("puts items within the vertical tolerance on one line, left to right", () => {
    expect(buildLines([item("B", 58, 700.5), item("A", 50, 700, 6)])).toEqual(["A B"]);
  });

  it("starts a new line when the vertical distance is larger than the tolerance", () => {
    expect(buildLines([item("A", 50, 700), item("B", 50, 690)])).toEqual(["A", "B"]);
  });

  it("joins touching pieces without a space", () => {
    expect(buildLines([item("Pay", 50, 700, 18), item("off", 68, 700, 18)])).toEqual(["Payoff"]);
  });

  it("uses one space for a word gap and a run of spaces for a column gap", () => {
    expect(buildLines([item("A", 50, 700, 6), item("B", 58, 700, 6)])).toEqual(["A B"]);
    expect(buildLines([item("A", 50, 700, 6), item("B", 300, 700, 6)])).toEqual([
      `A${COLUMN_SEPARATOR}B`,
    ]);
  });

  it("adds a space when a piece carries its own boundary whitespace", () => {
    expect(buildLines([item("A ", 50, 700, 6), item("B", 56, 700, 6)])).toEqual(["A B"]);
    expect(buildLines([item("A", 50, 700, 6), item(" B", 56, 700, 6)])).toEqual(["A B"]);
  });

  it("ignores whitespace-only items and uses the real gap instead", () => {
    const row = [item("Label", 50, 700, 30), item(" ", 80, 700, 300), item("$1.00", 400, 700, 30)];
    expect(buildLines(row)).toEqual([`Label${COLUMN_SEPARATOR}$1.00`]);
  });

  it("falls back to a default height when an item reports none", () => {
    expect(buildLines([item("A", 50, 700, 6, 0), item("B", 300, 700, 6, 0)])).toEqual([
      `A${COLUMN_SEPARATOR}B`,
    ]);
  });

  it("drops lines that are only whitespace", () => {
    expect(buildLines([item("  ", 50, 700), item("Text", 50, 650)])).toEqual(["Text"]);
  });
});
