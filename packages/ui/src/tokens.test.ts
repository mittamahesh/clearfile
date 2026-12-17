import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { colors } from "./tokens";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for the same color", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#4F46E5", "#4F46E5")).toBeCloseTo(1, 5);
  });
});

const { callout, status } = colors;

describe("Indigo tokens meet the 4.5:1 text standard", () => {
  const pairs: Array<[string, string, string]> = [
    ["ink on canvas", colors.ink, colors.canvas],
    ["ink on white", colors.ink, colors.surface],
    ["muted on white", colors.muted, colors.surface],
    ["muted on canvas", colors.muted, colors.canvas],
    ["muted on row hover", colors.muted, colors.rowHover],
    ["muted on hover", colors.muted, colors.hover],
    ["muted on attention", colors.muted, colors.attention],
    ["ink on selected row", colors.ink, colors.selected],
    ["white on indigo 600", colors.surface, colors.indigo600],
    ["white on indigo 700 (button hover)", colors.surface, colors.indigo700],
    ["indigo 600 on white (links)", colors.indigo600, colors.surface],
    ["indigo 800 on indigo 50", colors.indigo800, colors.indigo50],
    ["indigo 800 on white (active tab)", colors.indigo800, colors.surface],
    ["indigo 800 on hover (active filter)", colors.indigo800, colors.indigo50],
    ["held text on white (reject button)", status.held.text, colors.surface],
    ["held text on hover", status.held.text, colors.hover],
    ["review text on white (good-through date)", status.review.text, colors.surface],
    ["waiting text on white (nav)", status.waiting.text, colors.surface],
    ["waiting text on hover (nav hover)", status.waiting.text, colors.hover],
    ["white on held (badge on the phone tab bar)", colors.surface, status.held.text],
    ["highlight text on marker", colors.highlight.text, colors.highlight.background],
    ["white on ink (toast)", colors.surface, colors.ink],
    ...Object.entries(status).map(([name, c]): [string, string, string] => [
      `${name} chip`,
      c.text,
      c.background,
    ]),
    ...Object.entries(callout).map(([name, c]): [string, string, string] => [
      `${name} callout`,
      c.text,
      c.background,
    ]),
  ];

  it.each(pairs)("%s", (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Non-text contrast (3:1)", () => {
  it("focus ring is visible on canvas and surface", () => {
    expect(contrastRatio(colors.indigo600, colors.canvas)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(colors.indigo600, colors.surface)).toBeGreaterThanOrEqual(3);
  });

  it("status text colours stay readable on every row surface they can sit on", () => {
    for (const surface of [colors.surface, colors.rowHover, colors.selected, colors.attention]) {
      for (const c of Object.values(status)) {
        expect(contrastRatio(c.text, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
