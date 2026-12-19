import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture, fixtureMail } from "./adapters";
import { uploadDocument } from "./intake";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { createDemoRuntime, type DemoRuntime } from "./runtime";
import { addCureCredit, buildSettlement } from "./settlement";

async function oak(): Promise<DemoRuntime> {
  const rt = createDemoRuntime({ env: {} });
  await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
  await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport);
  uploadDocument(
    rt.ctx,
    rt.actAs("processor"),
    "file-48-oak",
    attachmentFromFixture(getDocument("doc-fees-oak")),
  );
  for (const id of ["doc-hoa-oak", "doc-tax-oak", "doc-fees-oak"])
    await processDocument(rt.ctx, id, rt.transport);
  return rt;
}

const view = (rt: DemoRuntime, fileId: string) => {
  const built = buildSettlement(rt.ctx, fileId);
  if (!built.ok) throw new Error(built.reason);
  return built.value;
};

describe("buildSettlement", () => {
  it("refuses an unknown file", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(buildSettlement(rt.ctx, "nope")).toEqual({ ok: false, reason: "File not found" });
  });

  it("works out the Maple payoff with one day of per diem past good-through", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-maple-payoff"), rt.transport);
    await processDocument(rt.ctx, "doc-payoff-maple", rt.transport);
    const { payoff } = view(rt, "file-123-maple");
    expect(payoff).toMatchObject({
      status: "ready",
      quotedCents: 21_240_018,
      extraDays: 1,
      extraInterestCents: 3842,
      totalCents: 21_243_860,
      stale: true,
      varianceCents: 190_018,
      evidence: { quote: "Total payoff amount: $212,400.18", page: 1 },
    });
    expect(payoff.display).toMatchObject({
      total: "$212,438.60",
      variance: "$1,900.18",
      estimate: "$210,500.00",
    });
  });

  it("leaves everything unknown, never zero, until the documents are read", () => {
    const rt = createDemoRuntime({ env: {} });
    const maple = view(rt, "file-123-maple");
    expect(maple.payoff).toMatchObject({ status: "unknown", totalCents: null });
    expect(maple.payoff.display.total).toBe("unknown");
    expect(maple.propertyTax.display.total).toBe("unknown");
    expect(maple.fees.display.tenFinal).toBe("unknown");
    expect(maple.canSignOff).toBe(false);
    expect(maple.signOffBlockers.join("\n")).toContain("Payoff not confirmed");
  });

  it("shows no payoff for a file with no loan to pay off", async () => {
    const rt = await oak();
    expect(view(rt, "file-48-oak").payoff).toMatchObject({ status: "not-applicable" });
  });

  it("splits the Oak tax bill and HOA dues by calendar days, to the cent", async () => {
    const rt = await oak();
    const { propertyTax, hoa } = view(rt, "file-48-oak");
    expect(propertyTax).toMatchObject({
      status: "ready",
      totalCents: 571_200,
      sellerDays: 356,
      buyerDays: 9,
    });
    expect((propertyTax.sellerShareCents ?? 0) + (propertyTax.buyerShareCents ?? 0)).toBe(571_200);
    expect(hoa).toMatchObject({ status: "ready", totalCents: 5419, sellerDays: 22, buyerDays: 9 });
    expect((hoa.sellerShareCents ?? 0) + (hoa.buyerShareCents ?? 0)).toBe(5419);
  });

  it("shows the Oak fee lines by bucket, with the 10% limit, the overage and the cure", async () => {
    const { fees } = view(await oak(), "file-48-oak");
    expect(fees.lines.map((l) => l.id)).toEqual([
      "origination",
      "appraisal",
      "prepaid-interest",
      "recording",
    ]);
    expect(fees.lines.at(-1)).toMatchObject({
      bucket: "ten-percent",
      display: { estimated: "$320.00", final: "$358.00" },
    });
    expect(fees).toMatchObject({ zeroIncreaseCents: 0, cureCents: 600, cureOutstandingCents: 600 });
    expect(fees.display.cure).toBe("$6.00");
  });

  it("adds a zero-tolerance increase to the cure in full", async () => {
    const rt = await oak();
    const facts = rt.ctx.ledger.facts["file-48-oak"];
    const origination = facts?.feeLines.find((l) => l.id === "origination");
    if (origination) origination.finalCents += 2500;
    const { fees } = view(rt, "file-48-oak");
    expect(fees).toMatchObject({ zeroIncreaseCents: 2500, cureCents: 3100 });
  });

  it("holds sign-off when the Closing Disclosure clock is not met or has not started", async () => {
    const rt = await oak();
    const facts = rt.ctx.ledger.facts["file-48-oak"];
    if (!facts) throw new Error("no facts");
    facts.cdReceivedOn = "2026-12-21";
    const blocked = view(rt, "file-48-oak").clock;
    expect(blocked).toMatchObject({ status: "blocked", earliestClosingDate: "2026-12-24" });
    expect(blocked.reason).toContain("before the earliest date");
    facts.cdReceivedOn = null;
    expect(view(rt, "file-48-oak").clock).toMatchObject({
      status: "unknown",
      earliestClosingDate: null,
    });
    facts.cdReceivedOn = "2101-01-01";
    expect(view(rt, "file-48-oak").clock.status).toBe("unknown");
  });

  it("blocks sign-off when the trust account does not balance, and never plugs the difference", async () => {
    const rt = await oak();
    rt.ctx.ledger.trust.bookBalanceCents += 1;
    const { trust, signOffBlockers } = view(rt, "file-48-oak");
    expect(trust).toMatchObject({ status: "blocked", balanced: false });
    expect(signOffBlockers.join("\n")).toContain("Trust account");
    rt.ctx.ledger.trust.bankBalanceCents = -1.5;
    expect(view(rt, "file-48-oak").trust.reason).toContain("could not be reconciled");
  });

  it("lists values a person still has to settle", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-cedar-payoff-by-loan"), rt.transport);
    await processDocument(rt.ctx, "doc-payoff-cedar", rt.transport);
    const blockers = view(rt, "file-9-cedar").signOffBlockers.join("\n");
    expect(blockers).toContain("the AI could not settle need a person");
    expect(blockers).toContain("Needs review");
  });

  it("works with no facts on record for the file", async () => {
    const rt = await oak();
    delete rt.ctx.ledger.facts["file-48-oak"];
    const v = view(rt, "file-48-oak");
    expect(v.fees.status).toBe("unknown");
    expect(v.propertyTax.status).toBe("unknown");
  });
});

describe("addCureCredit", () => {
  it("adds exactly the credit owed, once, and the Closing Disclosure date does not move", async () => {
    const rt = await oak();
    const before = view(rt, "file-48-oak");
    const done = addCureCredit(rt.ctx, rt.actAs("closer"), "file-48-oak");
    if (!done.ok) throw new Error(done.reason);
    expect(done.value.fees).toMatchObject({ creditsAppliedCents: 600, cureOutstandingCents: 0 });
    expect(done.value.fees.display.credits).toBe("$6.00");
    expect(done.value.clock).toEqual(before.clock);
    expect(rt.ctx.ledger.facts["file-48-oak"]?.cdReceivedOn).toBe("2026-12-16");
    expect(addCureCredit(rt.ctx, rt.actAs("closer"), "file-48-oak")).toEqual({
      ok: false,
      reason: "No tolerance credit is owed",
    });
  });

  it("refuses a client link and an unknown file", async () => {
    const rt = await oak();
    expect(addCureCredit(rt.ctx, rt.users.client, "file-123-maple").ok).toBe(false);
    expect(addCureCredit(rt.ctx, rt.actAs("closer"), "nope")).toEqual({
      ok: false,
      reason: "File not found",
    });
  });
});

describe("a file with no closing date", () => {
  it("leaves every figure that counts days to closing unknown, and never says it is on time", async () => {
    const rt = await oak();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-48-oak");
    if (!file) throw new Error("seed missing");
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, closingDate: UNKNOWN_CLOSING_DATE });
    const facts = rt.ctx.ledger.facts["file-48-oak"];
    if (facts) facts.cdReceivedOn = "2026-12-01";
    const v = view(rt, "file-48-oak");
    expect(v.clock.status).toBe("unknown");
    expect(v.clock.reason).toContain("closing date is not set yet");
    expect(v.propertyTax.status).toBe("unknown");
    expect(v.propertyTax.reason).toContain("closing date is not set yet");
    expect(v.hoa.status).toBe("unknown");
    expect(v.payoff.totalCents).toBeNull();
  });
});
