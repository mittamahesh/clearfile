import { ok, refuse } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { modelOf, present, unwrap } from "./guards";

describe("present", () => {
  it("returns what is there and stops on what is not", () => {
    expect(present(0, "zero")).toBe(0);
    expect(() => present(undefined, "The file")).toThrow("The file is missing");
  });
});

describe("unwrap", () => {
  it("returns the value of a good result and stops on a refusal", () => {
    expect(unwrap(ok(5))).toBe(5);
    expect(() => unwrap(refuse("no"))).toThrow("no");
  });
});

describe("modelOf", () => {
  it("returns the model of a good result and stops on a refusal", () => {
    expect(modelOf({ ok: true, model: 7 })).toBe(7);
    expect(() => modelOf({ ok: false, reason: "no file" })).toThrow("no file");
  });
});
