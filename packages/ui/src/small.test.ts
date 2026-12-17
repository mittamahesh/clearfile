import { describe, expect, it } from "vitest";
import { cx } from "./cx";
import { type IconName, iconPaths } from "./icons";
import { initials } from "./initials";
import { stepState } from "./steps";
import { nextTabIndex } from "./tabs-keys";

describe("cx", () => {
  it("joins names and skips anything falsy", () => {
    expect(cx("a", false, null, undefined, "b")).toBe("a b");
    expect(cx()).toBe("");
  });
});

describe("initials", () => {
  it("uses the first and last name", () => {
    expect(initials("Dana Kim")).toBe("DK");
    expect(initials("  maria  del  carmen ortega ")).toBe("MO");
  });

  it("handles one word and empty input", () => {
    expect(initials("Cher")).toBe("C");
    expect(initials("   ")).toBe("");
  });
});

describe("stepState", () => {
  it("marks earlier steps done, the current one current, and the rest upcoming", () => {
    expect([0, 1, 2, 3].map((i) => stepState(i, 2))).toEqual([
      "done",
      "done",
      "current",
      "upcoming",
    ]);
  });
});

describe("nextTabIndex", () => {
  it("wraps with the arrow keys", () => {
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
  });

  it("jumps with Home and End and ignores other keys", () => {
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
    expect(nextTabIndex("a", 0, 3)).toBeNull();
  });

  it("does nothing without tabs", () => {
    expect(nextTabIndex("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("icons", () => {
  it("every icon has a path made of drawing commands", () => {
    for (const name of Object.keys(iconPaths) as IconName[]) {
      expect(iconPaths[name]).toMatch(/^M[\d\s.,a-zA-Z-]+$/);
    }
  });
});
