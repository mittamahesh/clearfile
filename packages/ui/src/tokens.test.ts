import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { colors, darkColors, type Palette } from "./tokens";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for the same color", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#4F46E5", "#4F46E5")).toBeCloseTo(1, 5);
  });
});

const WHITE = "#FFFFFF";

describe.each([
  ["light", colors],
  ["dark", darkColors],
] as Array<[string, Palette]>)("%s theme", (_theme, palette) => {
  const { callout, status } = palette;
  const surfaces = [
    palette.canvas,
    palette.surface,
    palette.hover,
    palette.rowHover,
    palette.selected,
    palette.attention,
  ];

  describe("meets the 4.5:1 text standard", () => {
    const pairs: Array<[string, string, string]> = [
      ["ink on canvas", palette.ink, palette.canvas],
      ["ink on surface", palette.ink, palette.surface],
      ["muted on surface", palette.muted, palette.surface],
      ["muted on canvas", palette.muted, palette.canvas],
      ["muted on row hover", palette.muted, palette.rowHover],
      ["muted on hover", palette.muted, palette.hover],
      ["muted on attention", palette.muted, palette.attention],
      ["ink on selected row", palette.ink, palette.selected],
      ["on-fill on fill (primary button)", palette.onFill, palette.fill],
      ["on-fill on fill hover", palette.onFill, palette.fillHover],
      ["on-tint on tint (selected item)", palette.onTint, palette.tint],
      ["ink on tint (selected card)", palette.ink, palette.tint],
      ["muted on tint", palette.muted, palette.tint],
      ["on-tint on surface (active tab)", palette.onTint, palette.surface],
      ["on-panel on panel (sign-in panel)", palette.onPanel, palette.panel],
      ["accent on panel (bullets and links)", palette.accent, palette.panel],
      ["accent on surface (links)", palette.accent, palette.surface],
      ["accent on canvas", palette.accent, palette.canvas],
      ["accent on tint", palette.accent, palette.tint],
      ["accent on hover", palette.accent, palette.hover],
      ["accent on selected row", palette.accent, palette.selected],
      ["accent on row hover", palette.accent, palette.rowHover],
      ["held text on surface (reject button)", status.held.text, palette.surface],
      ["held text on hover", status.held.text, palette.hover],
      ["review text on surface (good-through date)", status.review.text, palette.surface],
      ["waiting text on surface (nav)", status.waiting.text, palette.surface],
      ["waiting text on hover (nav hover)", status.waiting.text, palette.hover],
      ["white on the danger badge (phone tab bar)", WHITE, palette.badgeDanger],
      ["highlight text on marker", palette.highlight.text, palette.highlight.background],
      ["message text on the toast", palette.toast.text, palette.toast.background],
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

  describe("non-text contrast (3:1)", () => {
    it("the focus ring is visible on canvas and surface", () => {
      expect(contrastRatio(palette.accent, palette.canvas)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(palette.accent, palette.surface)).toBeGreaterThanOrEqual(3);
    });

    it("the accent bars are visible on their track", () => {
      expect(contrastRatio(palette.accent, palette.track)).toBeGreaterThanOrEqual(3);
    });

    it("accent borders are visible on the tint", () => {
      expect(contrastRatio(palette.accent, palette.tint)).toBeGreaterThanOrEqual(3);
    });

    it("the status dots are visible on the surface", () => {
      for (const dot of Object.values(palette.dot)) {
        expect(contrastRatio(dot, palette.surface)).toBeGreaterThanOrEqual(3);
      }
    });
  });

  it("keeps ink and muted readable on every surface a row can sit on", () => {
    for (const surface of surfaces) {
      expect(contrastRatio(palette.ink, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.muted, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps status text readable on every row surface it can sit on", () => {
    for (const surface of surfaces) {
      for (const c of Object.values(status)) {
        expect(contrastRatio(c.text, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("the dark theme", () => {
  it("is darker than the light one where it matters", () => {
    expect(contrastRatio(darkColors.canvas, "#000000")).toBeLessThan(
      contrastRatio(colors.canvas, "#000000"),
    );
    expect(contrastRatio(darkColors.ink, "#000000")).toBeGreaterThan(
      contrastRatio(colors.ink, "#000000"),
    );
  });

  it("keeps the same pastel fill, with dark text on it, as the light theme", () => {
    expect(darkColors.fill).toBe(colors.fill);
    expect(contrastRatio(darkColors.onFill, darkColors.fill)).toBeGreaterThanOrEqual(4.5);
  });

  it("steps up from the canvas to the surface", () => {
    expect(contrastRatio(darkColors.surface, "#000000")).toBeGreaterThan(
      contrastRatio(darkColors.canvas, "#000000"),
    );
  });
});
