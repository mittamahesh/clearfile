import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colors } from "./tokens";

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

/** Every `--color-name: #hex;` in the theme, by name. */
function themeColors(): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    found.set(match[1] as string, (match[2] as string).toUpperCase());
  }
  return found;
}

describe("theme.css mirrors the design tokens", () => {
  const theme = themeColors();
  const expected: Array<[string, string]> = [
    ["canvas", colors.canvas],
    ["surface", colors.surface],
    ["line", colors.border],
    ["line-control", colors.borderControl],
    ["ink", colors.ink],
    ["muted", colors.muted],
    ["indigo-50", colors.indigo50],
    ["indigo-600", colors.indigo600],
    ["indigo-700", colors.indigo700],
    ["indigo-800", colors.indigo800],
    ["hover", colors.hover],
    ["row-hover", colors.rowHover],
    ["selected", colors.selected],
    ["attention", colors.attention],
    ["track", colors.track],
    ["highlight-bg", colors.highlight.background],
    ["highlight-fg", colors.highlight.text],
    ["dot-danger", colors.dot.danger],
    ["dot-clear", colors.dot.clear],
    ["dot-info", colors.dot.info],
    ...Object.entries(colors.status).flatMap(
      ([name, c]): Array<[string, string]> => [
        [`${name}-bg`, c.background],
        [`${name}-fg`, c.text],
      ],
    ),
    ...Object.entries(colors.callout).flatMap(
      ([name, c]): Array<[string, string]> => [
        [`${name}-bg`, c.background],
        [`${name}-fg`, c.text],
        [`${name}-line`, c.border],
      ],
    ),
  ];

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
