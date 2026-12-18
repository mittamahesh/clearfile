import { describe, expect, it } from "vitest";
import { ACTING_ROLES, DEFAULT_ACTING_ROLE, parseActingRole } from "./acting-user";

describe("parseActingRole", () => {
  it("reads each person the demo can act as", () => {
    for (const role of ACTING_ROLES) expect(parseActingRole(role)).toBe(role);
  });
  it("falls back to the closer for anything else, and never to a client", () => {
    expect(parseActingRole(undefined)).toBe(DEFAULT_ACTING_ROLE);
    expect(parseActingRole("client")).toBe("closer");
    expect(parseActingRole("admin")).toBe("closer");
  });
});
