import { describe, expect, it } from "vitest";
import { checkRoutingNumber } from "./routing-number";

describe("checkRoutingNumber", () => {
  it("accepts numbers whose check digit works out", () => {
    expect(checkRoutingNumber("021000021")).toEqual({ valid: true });
    expect(checkRoutingNumber("011401533")).toEqual({ valid: true });
  });

  it("rejects a wrong check digit", () => {
    expect(checkRoutingNumber("021000022")).toEqual({ valid: false, reason: "bad-check-digit" });
  });

  it("never completes or repairs a number that is not nine digits", () => {
    for (const bad of ["", "02100002", "0210000211", "02100002a", " 021000021"]) {
      expect(checkRoutingNumber(bad)).toEqual({ valid: false, reason: "not-nine-digits" });
    }
  });
});
