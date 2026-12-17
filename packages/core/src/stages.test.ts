import { describe, expect, it } from "vitest";
import { nextStage, previousStage, STAGES } from "./stages";

describe("nextStage", () => {
  it("walks the eight stages in order", () => {
    expect(STAGES).toHaveLength(8);
    expect(nextStage("intake")).toBe("requirements");
    expect(nextStage("settlement")).toBe("ready-to-sign");
    expect(nextStage("money-gate")).toBe("post-closing");
  });

  it("returns null after the last stage", () => {
    expect(nextStage("post-closing")).toBeNull();
  });
});

describe("previousStage", () => {
  it("steps back, and returns null before the first stage", () => {
    expect(previousStage("settlement")).toBe("chasing");
    expect(previousStage("intake")).toBeNull();
  });
});
