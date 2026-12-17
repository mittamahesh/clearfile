import { describe, expect, it } from "vitest";
import {
  checkInstructionsLocked,
  checkInstructionsUnchanged,
  checkRouting,
  differences,
  lastFour,
} from "./instructions";
import { cleanRelease, VALID_ROUTING } from "./scenario";
import type { VerifiedInstructions } from "./types";

const base = cleanRelease();
const requested = base.requested;
const verified = base.verified as VerifiedInstructions;

describe("lastFour", () => {
  it("shows only the last four digits", () => {
    expect(lastFour("5550019082")).toBe("9082");
    expect(lastFour("12-34")).toBe("1234");
    expect(lastFour("12")).toBe("12");
  });
});

describe("differences", () => {
  it("ignores case and spacing in the payee name only", () => {
    expect(differences({ ...requested, payeeName: "  first   BANK " }, verified)).toEqual([]);
  });

  it("names each field that differs", () => {
    expect(differences({ ...requested, payeeName: "Second Bank" }, verified)).toEqual([
      "payee name",
    ]);
    expect(differences({ ...requested, routingNumber: "123456789" }, verified)).toEqual([
      "routing number",
    ]);
    expect(differences({ ...requested, accountNumber: "5550014417" }, verified)).toEqual([
      "account ending 4417 differs from verified account ending 9082",
    ]);
  });

  it("treats a missing digit as a difference, never as a match", () => {
    expect(differences({ ...requested, accountNumber: "555001908" }, verified)).toHaveLength(1);
  });
});

describe("instructions-locked", () => {
  it("is held when nothing is verified on file", () => {
    expect(checkInstructionsLocked(requested, null)).toMatchObject({
      name: "instructions-locked",
      status: "held",
    });
  });

  it("is held, with the last four digits of both accounts, when the account differs", () => {
    const check = checkInstructionsLocked({ ...requested, accountNumber: "5550014417" }, verified);
    expect(check.status).toBe("held");
    expect(check.detail).toContain("account ending 4417 differs from verified account ending 9082");
    expect(check.detail).not.toContain("5550014417");
  });

  it("passes when every locked field matches", () => {
    expect(checkInstructionsLocked(requested, verified).status).toBe("pass");
  });
});

describe("instructions-unchanged", () => {
  const check = (changedAt: string | null, v = verified, r = requested) =>
    checkInstructionsUnchanged(r, v, changedAt);

  it("is held when never verified", () => {
    expect(checkInstructionsUnchanged(requested, null, null).status).toBe("held");
  });

  it("is held when the requested instructions differ from the verified ones", () => {
    expect(check(null, verified, { ...requested, accountNumber: "5550014417" }).status).toBe(
      "held",
    );
  });

  it("is held when a change arrived after the last verification", () => {
    expect(check("2026-03-11T00:00:00.000Z").status).toBe("held");
  });

  it("passes when the last change came before or at the verification, or there was none", () => {
    expect(check("2026-03-10T15:00:00.000Z").status).toBe("pass");
    expect(check("2026-03-01T00:00:00.000Z").status).toBe("pass");
    expect(check(null).status).toBe("pass");
  });

  it("fails when a time cannot be read, rather than guessing", () => {
    expect(check("yesterday").status).toBe("fail");
    expect(check("2026-03-01T00:00:00.000Z", { ...verified, verifiedAt: "soon" }).status).toBe(
      "fail",
    );
  });
});

describe("routing-number-valid", () => {
  it("passes a valid number", () => {
    expect(checkRouting(requested).status).toBe("pass");
  });

  it("fails a number that is not nine digits, and says it was not changed", () => {
    const c = checkRouting({ ...requested, routingNumber: VALID_ROUTING.slice(0, 8) });
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("not nine digits");
    expect(c.detail).toContain("not changed");
  });

  it("fails a bad check digit", () => {
    const c = checkRouting({ ...requested, routingNumber: "123456781" });
    expect(c).toMatchObject({ status: "fail" });
    expect(c.detail).toContain("check digit");
  });
});
