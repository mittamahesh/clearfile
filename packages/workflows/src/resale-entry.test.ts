import { describe, expect, it } from "vitest";
import { checkEntry, typeOfPath } from "./resale-entry";

describe("typeOfPath", () => {
  it.each([
    ["cert.regular_assessment_amount", "money"],
    ["cert.signature_date", "date"],
    ["cert.first_refusal", "yes-no"],
    ["cert.regular_assessment_period", "period"],
    ["cert.agent_email", "email"],
    ["cert.agent_phone", "phone"],
    ["insured", "text"],
    ["certificateDate", "date"],
    ["fee.fee-1.amount", "money"],
    ["fee.fee-1.description", "text"],
    ["fee.fee-1.payee", "text"],
    ["policy.policy-1.policyNumber", "text"],
    ["policy.policy-1.expiry", "date"],
    ["policy.policy-1.effective", "date"],
    ["party.party-2.address", "text"],
    ["party.party-2.name", "text"],
  ])("%s is a %s", (path, type) => {
    expect(typeOfPath(path)).toBe(type);
  });

  it.each([
    "cert.nothing",
    "fee.fee-1.colour",
    "fee..amount",
    "fee",
    "policy.policy-1.limit0",
    "policy.policy-1.type",
    "party.party-1.role",
    "other.x.y",
    "",
  ])("%j cannot be entered", (path) => {
    expect(typeOfPath(path)).toBeNull();
  });
});

describe("checkEntry", () => {
  it("never takes an empty value: unknown is never zero", () => {
    expect(checkEntry("money", "   ")).toEqual({
      ok: false,
      reason: "Unknown is never zero: enter a value or leave it unknown.",
    });
  });

  it("makes money canonical and refuses what is not money", () => {
    expect(checkEntry("money", "$1,250")).toEqual({ ok: true, value: "1250.00" });
    expect(checkEntry("money", "250.5")).toMatchObject({ ok: false });
    expect(checkEntry("money", "0.05")).toEqual({ ok: true, value: "0.05" });
    expect(checkEntry("money", "a lot")).toMatchObject({ ok: false });
  });

  it("takes only a real date", () => {
    expect(checkEntry("date", "2026-12-01")).toEqual({ ok: true, value: "2026-12-01" });
    expect(checkEntry("date", "2026-02-30")).toMatchObject({ ok: false });
    expect(checkEntry("date", "12/01/2026")).toMatchObject({ ok: false });
  });

  it("takes yes or no in any case, and a how-often value from its list", () => {
    expect(checkEntry("yes-no", " YES ")).toEqual({ ok: true, value: "yes" });
    expect(checkEntry("yes-no", "maybe")).toMatchObject({ ok: false });
    expect(checkEntry("period", "Quarterly")).toEqual({ ok: true, value: "quarterly" });
    expect(checkEntry("period", "weekly")).toMatchObject({ ok: false });
  });

  it("checks an email and a phone number", () => {
    expect(checkEntry("email", "Resale@Example.com")).toEqual({
      ok: true,
      value: "resale@example.com",
    });
    expect(checkEntry("email", "resale")).toMatchObject({ ok: false });
    expect(checkEntry("phone", "(555) 010-0142")).toEqual({ ok: true, value: "(555) 010-0142" });
    expect(checkEntry("phone", "010-0142")).toMatchObject({ ok: false });
  });

  it("keeps text short, plain and on one line", () => {
    expect(checkEntry("text", "Example   Management\n LLC")).toEqual({
      ok: true,
      value: "Example Management LLC",
    });
    expect(checkEntry("text", "x".repeat(501))).toMatchObject({ ok: false });
    expect(checkEntry("text", "bad\u0007text")).toMatchObject({ ok: false });
    expect(checkEntry("text", "bad\u007ftext")).toMatchObject({ ok: false });
  });
});
