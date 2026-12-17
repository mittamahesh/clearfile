import { describe, expect, it } from "vitest";
import { parseDemoState } from "./demo-state";

describe("parseDemoState", () => {
  it("accepts the three preview states", () => {
    expect(parseDemoState("loading")).toBe("loading");
    expect(parseDemoState("empty")).toBe("empty");
    expect(parseDemoState("error")).toBe("error");
  });

  it("uses the first value when given a list", () => {
    expect(parseDemoState(["empty", "error"])).toBe("empty");
  });

  it("falls back to the normal screen for anything else", () => {
    expect(parseDemoState(undefined)).toBe("ready");
    expect(parseDemoState("bogus")).toBe("ready");
    expect(parseDemoState([])).toBe("ready");
  });
});
