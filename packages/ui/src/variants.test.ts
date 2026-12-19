import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import {
  type ButtonVariant,
  buttonClasses,
  type ChipTone,
  chipClasses,
  chipColors,
} from "./variants";

describe("buttonClasses", () => {
  it("is a calm secondary button by default", () => {
    const classes = buttonClasses();
    expect(classes).toContain("bg-surface");
    expect(classes).toContain("rounded-control");
  });

  it("keeps touch targets at 44px on phones", () => {
    expect(buttonClasses()).toContain("min-h-11");
    expect(buttonClasses({ size: "lg" })).toContain("min-h-11");
    expect(buttonClasses({ size: "icon" })).toContain("size-11");
  });

  it.each(["primary", "secondary", "danger", "ghost"] as ButtonVariant[])(
    "styles %s",
    (variant) => {
      expect(buttonClasses({ variant })).toContain("border");
    },
  );

  it("makes the primary button a pastel fill with dark text, not white", () => {
    const classes = buttonClasses({ variant: "primary" });
    expect(classes).toContain("bg-fill");
    expect(classes).toContain("text-on-fill");
    expect(classes).toContain("hover:bg-fill-hover");
    expect(classes).not.toContain("text-white");
  });

  it("appends extra class names", () => {
    expect(buttonClasses({ className: "w-full" }).endsWith("w-full")).toBe(true);
  });
});

describe("chip tones", () => {
  const tones: ChipTone[] = ["clear", "review", "held", "waiting", "info"];

  it.each(tones)("%s uses its own colour pair", (tone) => {
    expect(chipClasses(tone)).toContain(tone === "info" ? "bg-tint" : `bg-${tone}-bg`);
  });

  it.each(tones)("%s text passes 4.5:1", (tone) => {
    const { background, text } = chipColors(tone);
    expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("appends extra class names", () => {
    expect(chipClasses("clear", "w-20")).toContain("w-20");
  });
});
