import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, parseTheme, THEME_LABEL, THEMES, themeAttribute } from "./theme";

describe("parseTheme", () => {
  it.each(THEMES)("keeps %s", (theme) => {
    expect(parseTheme(theme)).toBe(theme);
  });

  it("follows the device for anything else, or nothing", () => {
    expect(DEFAULT_THEME).toBe("system");
    expect(parseTheme(undefined)).toBe("system");
    expect(parseTheme("")).toBe("system");
    expect(parseTheme("purple")).toBe("system");
    expect(parseTheme("DARK")).toBe("system");
  });
});

describe("themeAttribute", () => {
  it("writes nothing for System, so the device decides", () => {
    expect(themeAttribute("system")).toBeUndefined();
    expect(themeAttribute("light")).toBe("light");
    expect(themeAttribute("dark")).toBe("dark");
  });
});

describe("THEME_LABEL", () => {
  it("names every choice", () => {
    expect(Object.keys(THEME_LABEL).sort()).toEqual([...THEMES].sort());
    expect(THEME_LABEL.dark).toBe("Dark");
  });
});
