import { describe, expect, it } from "vitest";
import { err, ok, unwrap } from "./result";

describe("result", () => {
  it("builds ok and error results", () => {
    expect(ok(5)).toEqual({ ok: true, value: 5 });
    expect(err("nope")).toEqual({ ok: false, reason: "nope" });
  });

  it("unwrap returns the value or throws loudly", () => {
    expect(unwrap(ok(7))).toBe(7);
    expect(() => unwrap(err("bad"))).toThrow("rules invariant broken: bad");
  });
});
