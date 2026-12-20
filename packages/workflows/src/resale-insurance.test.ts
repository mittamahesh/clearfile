import { describe, expect, it } from "vitest";
import { EXPIRING_SOON_DAYS, policyStatus } from "./resale-insurance";
import { fact } from "./resale-support";

const policy = (expiry: string | null) => ({
  id: "policy-1",
  type: "property" as const,
  policyNumber: fact("PR-1"),
  effective: fact("2026-01-01"),
  expiry: fact(expiry),
  limits: [],
});
const context = {
  today: "2026-12-17",
  closingDate: "2027-03-01" as string | null,
  certificateDate: null as string | null,
};
const code = (expiry: string | null, over: Partial<typeof context> = {}) =>
  policyStatus(policy(expiry), { ...context, ...over }).code;

describe("policyStatus", () => {
  it("is expired when it ended before today", () => {
    expect(code("2026-12-16")).toBe("expired");
    expect(policyStatus(policy("2026-12-16"), context).note).toBe("Expired on 2026-12-16.");
  });

  it("is not expired on the day it ends", () => {
    expect(code("2026-12-17", { closingDate: null })).toBe("expiring-soon");
  });

  it("ends before closing when the closing date is later than the end date", () => {
    expect(code("2027-02-28")).toBe("expires-before-closing");
    expect(policyStatus(policy("2027-02-28"), context).note).toContain(
      "before the closing date (2027-03-01)",
    );
  });

  it("uses the certificate date when the file has no closing date", () => {
    const only = { closingDate: null, certificateDate: "2027-03-01" };
    expect(code("2027-02-28", only)).toBe("expires-before-closing");
    expect(policyStatus(policy("2027-02-28"), { ...context, ...only }).note).toContain(
      "the certificate date",
    );
  });

  it("is ending soon inside the window and in force just outside it", () => {
    const open = { closingDate: null };
    expect(code("2027-01-16", open)).toBe("expiring-soon");
    expect(EXPIRING_SOON_DAYS).toBe(30);
    expect(code("2027-01-17", open)).toBe("in-force");
    expect(code("2027-06-01")).toBe("in-force");
  });

  it("is unknown, never in force, when the end date is not known or not a date", () => {
    expect(code(null)).toBe("unknown");
    expect(code("soon")).toBe("unknown");
    expect(policyStatus(policy(null), context).note).toContain("cannot be called in force");
  });

  it("ignores a closing date that is not a real date", () => {
    expect(code("2027-06-01", { closingDate: "never" })).toBe("in-force");
  });
});
