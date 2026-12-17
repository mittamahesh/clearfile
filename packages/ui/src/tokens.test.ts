import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { colors } from "./tokens";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for the same color", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#4F46E5", "#4F46E5")).toBeCloseTo(1, 5);
  });
});

describe("Indigo tokens meet the 4.5:1 text standard", () => {
  const pairs: Array<[string, string, string]> = [
    ["ink on canvas", colors.ink, colors.canvas],
    ["muted on white", colors.muted, colors.surface],
    ["white on indigo 600", colors.surface, colors.indigo600],
    ["indigo 800 on indigo 50", colors.indigo800, colors.indigo50],
    ...Object.entries(colors.status).map(([name, c]): [string, string, string] => [
      `${name} chip`,
      c.text,
      c.background,
    ]),
  ];

  it.each(pairs)("%s", (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
