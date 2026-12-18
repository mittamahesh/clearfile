import { transitionFile } from "@clearfile/core";
import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture, fixtureMail } from "./adapters";
import { uploadDocument } from "./intake";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { createDemoRuntime, type DemoRuntime } from "./runtime";
import { addCureCredit, buildSettlement } from "./settlement";
import { isSettlementSignedOff, signOffSettlement } from "./signoff";

const OAK = "file-48-oak";

/** Oak with its HOA, tax and recording fees read and the cure credit added: nothing in the way. */
async function readyOak(): Promise<DemoRuntime> {
  const rt = createDemoRuntime({ env: {} });
  await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
  await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport);
  uploadDocument(
    rt.ctx,
    rt.actAs("processor"),
    OAK,
    attachmentFromFixture(getDocument("doc-fees-oak")),
  );
  for (const id of ["doc-hoa-oak", "doc-tax-oak", "doc-fees-oak"])
    await processDocument(rt.ctx, id, rt.transport);
  addCureCredit(rt.ctx, rt.actAs("closer"), OAK);
  return rt;
}

describe("signOffSettlement", () => {
  it("lets a closer sign off, records who and when, and audits it", async () => {
    const rt = await readyOak();
    const closer = rt.actAs("closer");
    expect(isSettlementSignedOff(rt.ctx, OAK)).toBe(false);
    const signed = signOffSettlement(rt.ctx, closer, OAK);
    expect(signed).toMatchObject({ ok: true, value: { userId: closer.id } });
    expect(signed.ok && typeof signed.value.at).toBe("string");
    expect(isSettlementSignedOff(rt.ctx, OAK)).toBe(true);
    const events = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "settlement.signed-off");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ actorId: closer.id, subject: { id: OAK } });
    const view = buildSettlement(rt.ctx, OAK);
    expect(view.ok && view.value.signedOff?.userId).toBe(closer.id);
  });

  it("is what lets core move the file to the money gate", async () => {
    const rt = await readyOak();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, OAK);
    if (file === undefined) throw new Error("no file");
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, stage: "ready-to-sign" });
    const move = () =>
      transitionFile(rt.ctx, rt.actAs("closer"), OAK, "money-gate", {
        requirements: [],
        settlementSignedOff: isSettlementSignedOff(rt.ctx, OAK),
        openConflicts: 0,
        fundsReleased: false,
      });
    expect(move()).toEqual({ ok: false, reason: "The settlement has not been signed off" });
    signOffSettlement(rt.ctx, rt.actAs("closer"), OAK);
    expect(move().ok).toBe(true);
  });

  it("lets a manager sign off, and refuses a second sign-off", async () => {
    const rt = await readyOak();
    expect(signOffSettlement(rt.ctx, rt.actAs("manager"), OAK).ok).toBe(true);
    expect(signOffSettlement(rt.ctx, rt.actAs("closer"), OAK)).toEqual({
      ok: false,
      reason: "The settlement is already signed off",
    });
  });

  it("refuses a processor and a client link, and records nothing", async () => {
    const rt = await readyOak();
    expect(signOffSettlement(rt.ctx, rt.actAs("processor"), OAK)).toEqual({
      ok: false,
      reason: "A processor cannot sign off a settlement",
    });
    expect(signOffSettlement(rt.ctx, rt.users.client, OAK).ok).toBe(false);
    expect(isSettlementSignedOff(rt.ctx, OAK)).toBe(false);
    expect(
      rt.ctx.audit.list(rt.ctx.tenantId).some((e) => e.action === "settlement.signed-off"),
    ).toBe(false);
  });

  it("refuses while a blocker is open, naming the first and counting the rest", async () => {
    const rt = await readyOak();
    const facts = rt.ctx.ledger.facts[OAK];
    if (facts) facts.credits = [];
    const refused = signOffSettlement(rt.ctx, rt.actAs("closer"), OAK);
    expect(refused).toMatchObject({ ok: false });
    expect(!refused.ok && refused.reason).toMatch(
      /^The settlement cannot be signed off yet: Recording fees/,
    );
    expect(isSettlementSignedOff(rt.ctx, OAK)).toBe(false);
  });

  it("refuses with a count when several things are in the way", () => {
    const rt = createDemoRuntime({ env: {} });
    const refused = signOffSettlement(rt.ctx, rt.actAs("closer"), "file-123-maple");
    expect(!refused.ok && refused.reason).toMatch(/\(and \d+ more\)$/);
  });

  it("refuses an unknown file, and a file with no order facts", async () => {
    const rt = await readyOak();
    expect(signOffSettlement(rt.ctx, rt.actAs("closer"), "nope")).toEqual({
      ok: false,
      reason: "File not found",
    });
    delete rt.ctx.ledger.facts[OAK];
    expect(signOffSettlement(rt.ctx, rt.actAs("closer"), OAK).ok).toBe(false);
    expect(isSettlementSignedOff(rt.ctx, OAK)).toBe(false);
  });
});
