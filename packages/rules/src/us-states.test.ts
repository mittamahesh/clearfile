import { describe, expect, it } from "vitest";
import {
  isUsStateCode,
  OFFICE_HOME_STATE,
  parseStateCode,
  stateFromAddress,
  stateName,
  US_STATES,
} from "./us-states";

describe("US_STATES", () => {
  it("holds the 50 states and DC, once each", () => {
    expect(US_STATES).toHaveLength(51);
    expect(new Set(US_STATES.map(([code]) => code)).size).toBe(51);
    expect(isUsStateCode("DC")).toBe(true);
    expect(isUsStateCode(OFFICE_HOME_STATE)).toBe(true);
  });
});

describe("isUsStateCode and stateName", () => {
  it("accepts only upper-case codes of a state or DC", () => {
    for (const ok of ["WA", "TX", "CA", "NY", "DC"]) expect(isUsStateCode(ok)).toBe(true);
    for (const bad of ["wa", "ZZ", "W", "WAS", "", "PR", "Wa"])
      expect(isUsStateCode(bad)).toBe(false);
    expect(stateName("WA")).toBe("Washington");
    expect(stateName("ZZ")).toBeNull();
  });
});

describe("parseStateCode", () => {
  it("trims and upper-cases, and refuses anything that is not a state", () => {
    expect(parseStateCode(" wa ")).toBe("WA");
    expect(parseStateCode("dc")).toBe("DC");
    expect(parseStateCode("")).toBeNull();
    expect(parseStateCode("Washington")).toBeNull();
    expect(parseStateCode("ZZ")).toBeNull();
  });
});

describe("stateFromAddress", () => {
  it("reads the state at the end of an address, with or without a ZIP code", () => {
    expect(stateFromAddress("100 Example Way, Olympia, WA 98501")).toBe("WA");
    expect(stateFromAddress("100 Example Way, Olympia, WA 98501-1234")).toBe("WA");
    expect(stateFromAddress("100 Example Way, Olympia, WA")).toBe("WA");
    expect(stateFromAddress("100 Example Way, Olympia,WA  98501  ")).toBe("WA");
    expect(stateFromAddress("200 Sample Road, Round Rock, TX 78664")).toBe("TX");
    expect(stateFromAddress("1 Main St, Washington, DC 20001")).toBe("DC");
  });

  it("gives null when the address has no state, never a guess", () => {
    for (const none of [
      "",
      "100 Example Way",
      "100 Example Way, Olympia",
      "100 Example Way, Olympia 98501",
      "100 Example Way Olympia WA 98501",
      "100 Example Way, Olympia, Washington 98501",
      "100 Example Way, Olympia, ZZ 98501",
      "100 Example Way, Olympia, wa 98501",
      "100 Example Way, Apt 4B",
      "100 Example Way, Olympia, WA 9850",
      "100 Example Way, WA 98501, Olympia",
    ]) {
      expect(stateFromAddress(none), none).toBeNull();
    }
  });
});
