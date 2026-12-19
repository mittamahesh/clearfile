import { describe, expect, it } from "vitest";
import { intakeMode } from "./intake-mode";

describe("intakeMode", () => {
  it("is the demo with nothing set, or with recorded AI", () => {
    expect(intakeMode({})).toBe("demo");
    expect(intakeMode({ AI_MODE: "recorded" })).toBe("demo");
    expect(intakeMode({ AI_MODE: "", WORKSPACE_MODE: "demo" })).toBe("demo");
  });

  it("is live when AI reads for real", () => {
    expect(intakeMode({ AI_MODE: "live" })).toBe("live");
  });

  it("is live when the workspace starts empty, even without AI", () => {
    expect(intakeMode({ WORKSPACE_MODE: "live" })).toBe("live");
  });

  it("only takes the exact words, so a typo never turns the demo into a live page", () => {
    expect(intakeMode({ AI_MODE: "LIVE" })).toBe("demo");
    expect(intakeMode({ WORKSPACE_MODE: "true" })).toBe("demo");
  });
});
