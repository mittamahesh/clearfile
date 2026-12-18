import {
  addCureCredit,
  createDemoRuntime,
  type DemoRuntime,
  signOffSettlement,
} from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { primeDemo } from "./demo-prime";
import { loadSettlementPage } from "./settlement-page";
import { blockerTarget, type SettlementModel } from "./settlement-view";

async function primed(): Promise<DemoRuntime> {
  const rt = createDemoRuntime({ env: {} });
  await primeDemo(rt);
  return rt;
}

function model(rt: DemoRuntime, id: string): SettlementModel {
  const page = loadSettlementPage(rt, id);
  if (!page.found || page.refused !== null) throw new Error("no model");
  return page.model;
}

describe("48 Oak Ave, $6.00 over the 10% limit", () => {
  let rt: DemoRuntime;
  beforeAll(async () => {
    rt = await primed();
  });

  it("shows $320.00, $358.00 and the $352.00 limit, and the credit that cures it", () => {
    const oak = model(rt, "48-oak-ave");
    const recording = oak.fees.groups.flatMap((g) => g.rows).find((r) => r.id === "recording");
    expect(recording).toMatchObject({
      estimated: "$320.00",
      final: "$358.00",
      change: "+$38.00",
      limit: "10% (up to $352.00)",
      result: { tone: "review", label: "Over by $6.00" },
      flagged: true,
    });
    expect(oak.fees).toMatchObject({ owed: "$6.00", canAddCredit: true, overCount: 1 });
    expect(oak.fees.groups.map((g) => g.bucket)).toEqual(["zero", "ten-percent", "unlimited"]);
    expect(oak.stats.map((s) => s.value)).toEqual(["On time", "1 of 4", "$6.00", "2 of 2 checked"]);
    expect(oak.blockers).toEqual([
      {
        text: "Recording fees $358.00 are $6.00 over the 10% limit of $352.00: add a $6.00 credit.",
        href: "#fees",
        action: "Go to the fees",
      },
    ]);
    expect(oak.canSignOff).toBe(false);
    expect(oak.payoff).toBeNull();
  });

  it("names the clock days and the trust differences", () => {
    const oak = model(rt, "file-48-oak");
    expect(oak.clock).toMatchObject({ earliest: "Sat, Dec 19", received: "Wed, Dec 16" });
    expect(oak.trust).toMatchObject({ chip: "Balanced", tone: "clear" });
    expect(oak.trust.differences.map((d) => [d.value, d.balanced])).toEqual([
      ["$0.00", true],
      ["$0.00", true],
    ]);
    expect(oak.trust.columns[0]?.note).toContain("deposit in transit $5,000.00");
    expect(oak.subtitle).toContain("Buyer M. Patel");
    expect(oak.subtitle).toContain("Summit Bank");
  });

  it("clears the blocker once the credit is added, and the clock does not move", () => {
    const before = model(rt, "48-oak-ave").clock;
    const added = addCureCredit(rt.ctx, rt.actAs("closer"), "file-48-oak");
    expect(added.ok).toBe(true);
    const oak = model(rt, "48-oak-ave");
    expect(oak.clock).toEqual(before);
    expect(oak.fees).toMatchObject({ owed: "$0.00", canAddCredit: false, overCount: 0 });
    expect(oak.fees.note).toContain("$6.00 credit has been added");
    expect(
      oak.fees.groups.flatMap((g) => g.rows).find((r) => r.id === "recording")?.result,
    ).toEqual({ tone: "clear", label: "Cured by credit" });
    expect(oak.stats[2]).toMatchObject({ value: "$0.00", hint: "$6.00 added" });
    expect(oak.blockers).toEqual([]);
    expect(oak.canSignOff).toBe(true);
  });
});

describe("who signed the settlement off", () => {
  it("is nobody until a closer signs, then the name and the time in words", async () => {
    const rt = await primed();
    expect(model(rt, "48-oak-ave").signedOff).toBeNull();
    addCureCredit(rt.ctx, rt.actAs("closer"), "file-48-oak");
    expect(signOffSettlement(rt.ctx, rt.actAs("closer"), "file-48-oak").ok).toBe(true);
    expect(model(rt, "48-oak-ave").signedOff).toEqual({
      by: "Cleo Closer",
      when: expect.stringMatching(/^[A-Z][a-z]{2} \d{1,2}, \d{4} at \d{1,2}:\d{2} (am|pm)$/),
    });
  });

  it("falls back to 'Someone' when the signer is no longer in the team", async () => {
    const rt = await primed();
    addCureCredit(rt.ctx, rt.actAs("closer"), "file-48-oak");
    signOffSettlement(rt.ctx, rt.actAs("closer"), "file-48-oak");
    const facts = rt.ctx.ledger.facts["file-48-oak"];
    if (facts?.settlementSignoff) facts.settlementSignoff.userId = "gone";
    expect(model(rt, "48-oak-ave").signedOff?.by).toBe("Someone");
  });
});

describe("123 Maple St payoff", () => {
  it("shows the total, per diem, evidence and the stale warning", async () => {
    const maple = model(await primed(), "123-maple-st");
    expect(maple.payoff).toMatchObject({
      status: "ready",
      total: "$212,438.60",
      quoted: "$212,400.18",
      perDiem: "$38.42",
      goodThrough: "Dec 21, 2026",
      extraLine: "1 extra day of interest, $38.42",
      evidence: { quote: "Total payoff amount: $212,400.18", page: 1 },
    });
    expect(maple.payoff?.stale).toContain("runs out on Dec 21, 2026");
    expect(maple.payoff?.varianceNote).toBe(
      "The letter is $1,900.18 above the $210,500.00 estimate.",
    );
    expect(maple.blockers.some((b) => b.text.startsWith("Needs review"))).toBe(true);
  });
});

describe("a file with nothing read yet", () => {
  it("says unknown, never zero, and blocks sign-off", () => {
    const rt = createDemoRuntime({ env: {} });
    const birch = model(rt, "310-birch-ln");
    expect(birch.fees).toMatchObject({ status: "unknown", owed: null, groups: [] });
    expect(birch.stats.map((s) => s.value)).toEqual([
      "Not started",
      "Unknown",
      "Unknown",
      "0 of 2 checked",
    ]);
    expect(birch.stats[2]?.hint).toBe("Fees not read yet");
    expect(birch.payoff).toBeNull();
    expect(birch.canSignOff).toBe(false);
    expect(birch.subtitle).not.toContain("null");
  });

  it("shows an unread payoff as unknown, not as a total", () => {
    const elm = model(createDemoRuntime({ env: {} }), "77-elm-st");
    expect(elm.payoff).toMatchObject({ status: "unknown", total: "unknown", extraLine: "unknown" });
    expect(elm.payoff?.stale).toBeNull();
    expect(elm.payoff?.variance).toBeNull();
  });
});

describe("loadSettlementPage", () => {
  it("does not find a file that is not there", () => {
    expect(loadSettlementPage(createDemoRuntime({ env: {} }), "nope")).toEqual({ found: false });
  });
});

describe("blockerTarget", () => {
  it("sends each kind of blocker to where it is fixed", () => {
    expect(blockerTarget("Three-day clock: x", "a-b")).toEqual({
      href: "#clock",
      action: "See the clock",
    });
    expect(blockerTarget("Trust account: x", "a-b")).toEqual({
      href: "#trust",
      action: "See the trust account",
    });
    expect(blockerTarget("Needs review: x", "a-b")).toEqual({
      href: "/files/a-b",
      action: "Open the file",
    });
  });
});
