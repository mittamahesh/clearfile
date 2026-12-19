import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colors, darkColors, type Palette } from "./tokens";

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

/** Every `--color-name: #hex;` in one piece of the stylesheet, by name. */
function colorsIn(part: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of part.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    found.set(match[1] as string, (match[2] as string).toUpperCase());
  }
  return found;
}

/** The light theme is everything before the dark theme's comment. */
const DARK_MARKER = "The dark theme.";
const lightPart = css.slice(0, css.indexOf(DARK_MARKER));
const darkPart = css.slice(css.indexOf(DARK_MARKER));
/** The dark values are written twice: for a chosen theme and for "System" on a dark device. */
const darkByChoice = darkPart.slice(darkPart.indexOf(':root[data-theme="dark"]'));
const [chosenDark, systemDark] = [
  darkByChoice.slice(0, darkByChoice.indexOf("@media")),
  darkByChoice.slice(darkByChoice.indexOf("@media")),
];

/** The name of each colour in theme.css and the value tokens.ts gives it in this palette. */
function expectedFor(palette: Palette): Array<[string, string]> {
  return [
    ["canvas", palette.canvas],
    ["surface", palette.surface],
    ["line", palette.border],
    ["line-control", palette.borderControl],
    ["ink", palette.ink],
    ["muted", palette.muted],
    ["indigo-50", palette.indigo50],
    ["indigo-600", palette.indigo600],
    ["indigo-700", palette.indigo700],
    ["indigo-800", palette.indigo800],
    ["accent", palette.accent],
    ["fill", palette.fill],
    ["fill-hover", palette.fillHover],
    ["on-fill", palette.onFill],
    ["tint", palette.tint],
    ["on-tint", palette.onTint],
    ["panel", palette.panel],
    ["on-panel", palette.onPanel],
    ["hover", palette.hover],
    ["row-hover", palette.rowHover],
    ["selected", palette.selected],
    ["attention", palette.attention],
    ["track", palette.track],
    ["badge-danger", palette.badgeDanger],
    ["toast-bg", palette.toast.background],
    ["toast-fg", palette.toast.text],
    ["scrim", palette.scrim],
    ["highlight-bg", palette.highlight.background],
    ["highlight-fg", palette.highlight.text],
    ["dot-danger", palette.dot.danger],
    ["dot-clear", palette.dot.clear],
    ["dot-info", palette.dot.info],
    ...Object.entries(palette.status).flatMap(
      ([name, c]): Array<[string, string]> => [
        [`${name}-bg`, c.background],
        [`${name}-fg`, c.text],
      ],
    ),
    ...Object.entries(palette.callout).flatMap(
      ([name, c]): Array<[string, string]> => [
        [`${name}-bg`, c.background],
        [`${name}-fg`, c.text],
        [`${name}-line`, c.border],
      ],
    ),
  ];
}

describe("theme.css mirrors the design tokens", () => {
  const theme = colorsIn(lightPart);
  const expected = expectedFor(colors);

  it.each(expected)("--color-%s", (name, hex) => {
    expect(theme.get(name)).toBe(hex.toUpperCase());
  });

  it("defines nothing that tokens.ts does not know", () => {
    const known = new Set(expected.map(([name]) => name));
    const extra = [...theme.keys()].filter((name) => !known.has(name) && name !== "white");
    expect(extra).toEqual([]);
  });

  it("switches off the default palette and shadows", () => {
    expect(css).toContain("--color-*: initial;");
    expect(css).toContain("--shadow-*: initial;");
  });

  it("draws a visible focus ring", () => {
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*2px solid/);
  });
});

describe("the dark theme in theme.css mirrors darkColors", () => {
  const expected = expectedFor(darkColors);

  it.each([
    ["a chosen dark theme", chosenDark],
    ["System on a dark device", systemDark],
  ])("%s has every colour, with the right value", (_name, part) => {
    const found = colorsIn(part);
    for (const [name, hex] of expected) {
      expect(found.get(name), name).toBe(hex.toUpperCase());
    }
    expect([...found.keys()].sort()).toEqual(expected.map(([name]) => name).sort());
  });

  it("follows the device only when no theme was chosen", () => {
    expect(systemDark).toContain("prefers-color-scheme: dark");
    expect(systemDark).toContain(':root:not([data-theme="light"])');
    expect(chosenDark).toContain("color-scheme: dark");
  });

  it("tells the browser which scheme is in use, so form controls follow", () => {
    expect(css).toContain(':root[data-theme="light"]');
    expect(css).toMatch(/:root\[data-theme="light"\]\s*{\s*color-scheme: light;/);
  });
});
