import { describe, expect, it } from "vitest";
import * as ai from "./index";

describe("package surface", () => {
  it("exports nothing that can send, approve or release", () => {
    const risky = /send|approve|release|submit|wire\b|forward|publish/i;
    const names = Object.keys(ai);
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((name) => risky.test(name))).toEqual([]);
  });

  it("exports the main entry points", () => {
    expect(typeof ai.readDocument).toBe("function");
    expect(typeof ai.classifyInbound).toBe("function");
    expect(typeof ai.draftMessage).toBe("function");
    expect(typeof ai.createLiveTransport).toBe("function");
    expect(typeof ai.createGeminiTransport).toBe("function");
    expect(typeof ai.RecordedTransport).toBe("function");
  });
});
