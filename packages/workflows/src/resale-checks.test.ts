import { describe, expect, it } from "vitest";
import { checkResale } from "./resale-checks";
import { VERIFY_BY_PHONE } from "./resale-flags";
import { demoFacts } from "./resale-support";

const NOW = { today: "2026-12-17", closingDate: "2026-12-22" as string | null };

describe("checkResale on the demo package", () => {
  it("lists the seven attachments as seen or not seen, never missing", async () => {
    const { facts, pages } = await demoFacts();
    const checks = checkResale(facts, pages, NOW);
    expect(checks.certificateSeen).toBe(true);
    const status = Object.fromEntries(checks.checklist.map((row) => [row.kind, row.status]));
    expect(status).toEqual({
      restrictions: "seen",
      rules: "seen",
      bylaws: "seen",
      "balance-sheet": "not-seen",
      budget: "seen",
      "insurance-certificate": "seen",
      "governmental-notices": "not-seen",
    });
    expect(checks.checklist.find((row) => row.kind === "bylaws")?.pages).toBe("page 5");
    expect(checks.checklist.find((row) => row.kind === "insurance-certificate")?.pages).toBe(
      "pages 8 to 9",
    );
    expect(JSON.stringify(checks)).not.toMatch(/missing/i);
  });

  it("flags the repeated insurance certificate", async () => {
    const { facts, pages } = await demoFacts();
    const checks = checkResale(facts, pages, NOW);
    expect(checks.duplicates).toEqual([{ from: 10, to: 11, ofFrom: 8, ofTo: 9 }]);
    expect(checks.flags.find((flag) => flag.code === "duplicate-pages")?.detail).toContain(
      "pages 10 to 11 repeat pages 8 to 9",
    );
  });

  it("flags the two payment addresses and the two manager names, with the phone rule", async () => {
    const { facts, pages } = await demoFacts();
    const flags = checkResale(facts, pages, NOW).flags;
    const address = flags.find((flag) => flag.code === "payment-address-differs");
    expect(address?.severity).toBe("high");
    expect(address?.detail).toContain("Verify by phone to a number you already trust");
    expect(address?.detail).toContain(VERIFY_BY_PHONE);
    expect(address?.evidence.map((e) => e.page)).toEqual([2, 7]);
    expect(address?.evidence.every((e) => e.quote !== null)).toBe(true);
    expect(flags.some((flag) => flag.code === "payee-name-differs")).toBe(false);
    expect(flags.find((flag) => flag.code === "manager-differs")?.evidence).toHaveLength(2);
  });

  it("flags a total due that is more than one regular assessment, and asks for the ledger", async () => {
    const { facts, pages } = await demoFacts();
    const flag = checkResale(facts, pages, NOW).flags.find(
      (entry) => entry.code === "total-due-over-one-period",
    );
    expect(flag?.detail).toContain("$1,250.00 is due and unpaid");
    expect(flag?.detail).toContain("more than one regular assessment of $250.00 quarterly");
    expect(flag?.detail).toContain("Ask for the ledger and a figure for the closing date");
  });

  it("finds the expired policy, the one ending soon, and the one in force", async () => {
    const { facts, pages } = await demoFacts();
    const checks = checkResale(facts, pages, NOW);
    expect(checks.insurance.map((policy) => [policy.type, policy.code])).toEqual([
      ["general-liability", "expiring-soon"],
      ["property", "expired"],
      ["umbrella", "in-force"],
    ]);
    expect(checks.flags.find((flag) => flag.code === "insurance-expired")?.severity).toBe("high");
  });

  it("adds the transfer fees only because every amount was read", async () => {
    const { facts, pages } = await demoFacts();
    const fees = checkResale(facts, pages, NOW).transferFees;
    expect(fees.totalCents).toBe(37_500);
    expect(fees.rows.map((row) => row.payee)).toEqual([
      "Example Management LLC",
      "Sample Ridge Homeowners Association",
      null,
    ]);
  });

  it("never marks anything verified", async () => {
    const { facts, pages } = await demoFacts();
    const text = JSON.stringify(checkResale(facts, pages, NOW));
    expect(text).not.toMatch(/"verified"|is verified|marked verified as/i);
  });
});

describe("checkResale when things are unknown", () => {
  it("says the form was not seen, and compares nothing it cannot read", async () => {
    const { facts, pages } = await demoFacts();
    const bare = {
      ...facts,
      documents: [],
      certificate: {
        ...facts.certificate,
        total_due_unpaid: { ...facts.certificate.total_due_unpaid, value: null },
      },
    } as typeof facts;
    const checks = checkResale(bare, pages, NOW);
    expect(checks.certificateSeen).toBe(false);
    expect(checks.flags.map((flag) => flag.code)).toContain("certificate-not-seen");
    expect(checks.flags.map((flag) => flag.code)).toContain("total-due-not-compared");
    expect(checks.checklist.every((row) => row.status === "not-seen")).toBe(true);
  });
});
