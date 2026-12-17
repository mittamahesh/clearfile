import { afterEach, describe, expect, it } from "vitest";
import { getRuntime, resetRuntime } from "./runtime";

afterEach(() => resetRuntime());

describe("getRuntime", () => {
  it("returns the same workspace on every call", () => {
    expect(getRuntime()).toBe(getRuntime());
  });

  it("starts from the seed again after a reset", () => {
    const first = getRuntime();
    resetRuntime();
    expect(getRuntime()).not.toBe(first);
  });

  it("runs on recorded AI answers by default, with no key needed", () => {
    expect(getRuntime().mode).toBe("recorded");
  });
});
