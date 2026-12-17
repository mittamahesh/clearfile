import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyDocuments, buildChecklist, confirmRequirement } from "./checklist";
import type { Requirement } from "./schemas";
import { STAGES, type Stage } from "./stages";
import { makeContext, makeDocument, makeFile, makeUser, TENANT_A, TENANT_B } from "./testing";
import { guardTransition, type TransitionFacts, transitionFile } from "./transitions";

const pat = makeUser();
const cleo = makeUser({ id: "user-cleo", role: "closer" });

function resolvedAll(): Requirement[] {
  return buildChecklist(makeFile()).map((r) => ({ ...r, status: "satisfied" as const }));
}

const ready: TransitionFacts = {
  requirements: resolvedAll(),
  settlementSignedOff: true,
  openConflicts: 0,
  fundsReleased: true,
};

describe("guardTransition", () => {
  it("allows each forward step when its guard is met", () => {
    for (let i = 0; i < STAGES.length - 1; i += 1) {
      const from = STAGES[i] as Stage;
      const to = STAGES[i + 1] as Stage;
      expect(guardTransition(makeFile({ stage: from }), to, ready)).toBeNull();
    }
  });

  it("refuses staying put, skipping ahead, and moving a closed file", () => {
    expect(guardTransition(makeFile(), "intake", ready)).toMatch(/already/);
    expect(guardTransition(makeFile(), "settlement", ready)).toMatch(/skip/);
    expect(guardTransition(makeFile({ stage: "post-closing" }), "settlement", ready)).toMatch(
      /closed/,
    );
  });

  it("needs a written reason to move back", () => {
    const file = makeFile({ stage: "ready-to-sign" });
    expect(guardTransition(file, "settlement", ready)).toMatch(/reason/);
    expect(guardTransition(file, "settlement", ready, { reason: "  " })).toMatch(/reason/);
    expect(guardTransition(file, "settlement", ready, { reason: "Fees changed" })).toBeNull();
  });

  it("intake needs the parties for the file type", () => {
    const bare = makeFile({ parties: [{ role: "buyer", name: "Bea" }] });
    expect(guardTransition(bare, "requirements", ready)).toBe("Intake is missing: seller");
    const refi = makeFile({ type: "refinance", parties: [{ role: "buyer", name: "Bea" }] });
    expect(guardTransition(refi, "requirements", ready)).toBe("Intake is missing: lender");
  });

  it("needs a checklist before commitment", () => {
    const file = makeFile({ stage: "requirements" });
    expect(guardTransition(file, "commitment", { ...ready, requirements: [] })).toMatch(
      /checklist/,
    );
  });

  it("needs the commitment before chasing", () => {
    const file = makeFile({ stage: "commitment" });
    const open = buildChecklist(makeFile());
    expect(guardTransition(file, "chasing", { ...ready, requirements: open })).toMatch(
      /commitment/,
    );
    expect(guardTransition(file, "chasing", { ...ready, requirements: [] })).toMatch(/commitment/);
    const withCommitment = applyDocuments(open, [makeDocument({ kind: "commitment" })]);
    expect(guardTransition(file, "chasing", { ...ready, requirements: withCommitment })).toBeNull();
  });

  it("needs conflicts cleared before settlement", () => {
    const file = makeFile({ stage: "chasing" });
    expect(guardTransition(file, "settlement", { ...ready, openConflicts: 2 })).toMatch(
      /2 conflicting/,
    );
  });

  it("cannot enter ready-to-sign while any requirement is open or waived without a reason", () => {
    const file = makeFile({ stage: "settlement" });
    const open = buildChecklist(makeFile());
    expect(guardTransition(file, "ready-to-sign", { ...ready, requirements: open })).toMatch(
      /Unsatisfied requirements: purchase-contract/,
    );
    const noReason = resolvedAll().map((r, i) =>
      i === 0 ? { ...r, status: "waived" as const } : r,
    );
    expect(guardTransition(file, "ready-to-sign", { ...ready, requirements: noReason })).toMatch(
      /purchase-contract/,
    );
    const waived = resolvedAll().map((r, i) =>
      i === 0 ? { ...r, status: "waived" as const, waivedReason: "Not needed" } : r,
    );
    expect(guardTransition(file, "ready-to-sign", { ...ready, requirements: waived })).toBeNull();
    expect(guardTransition(file, "ready-to-sign", { ...ready, requirements: [] })).toMatch(
      /checklist/,
    );
  });

  it("cannot enter money-gate without a signed-off settlement", () => {
    const file = makeFile({ stage: "ready-to-sign" });
    expect(guardTransition(file, "money-gate", { ...ready, settlementSignedOff: false })).toMatch(
      /signed off/,
    );
  });

  it("cannot enter post-closing before funds are released", () => {
    const file = makeFile({ stage: "money-gate" });
    expect(guardTransition(file, "post-closing", { ...ready, fundsReleased: false })).toMatch(
      /released/,
    );
  });
});

describe("transitionFile", () => {
  it("moves a file through all eight stages, writing an audit event for each move", () => {
    const ctx = makeContext();
    ctx.store.files.put(TENANT_A, makeFile());
    for (const stage of STAGES.slice(1)) {
      const result = transitionFile(ctx, cleo, "file-maple", stage, ready);
      expect(result).toMatchObject({ ok: true, value: { stage } });
    }
    const file = ctx.store.files.get(TENANT_A, "file-maple");
    expect(file?.stage).toBe("post-closing");
    expect(file?.stageHistory.map((h) => h.to)).toEqual(STAGES.slice(1));
    expect(file?.stageHistory[0]).toMatchObject({ from: "intake", actorId: "user-cleo" });
    const events = ctx.audit.list(TENANT_A);
    expect(events).toHaveLength(7);
    expect(events.map((e) => e.after)).toEqual(STAGES.slice(1));
    expect(events[0]).toMatchObject({ action: "file.stage-changed", before: "intake" });
    expect(ctx.audit.verify(TENANT_A)).toEqual({ ok: true });
  });

  it("records the reason on a backward move", () => {
    const ctx = makeContext();
    ctx.store.files.put(TENANT_A, makeFile({ stage: "ready-to-sign" }));
    const result = transitionFile(ctx, cleo, "file-maple", "settlement", ready, {
      reason: " Fees changed ",
    });
    expect(result.ok && result.value.stageHistory[0]?.note).toBe("Fees changed");
  });

  it("an illegal transition changes nothing and writes no audit event", () => {
    const ctx = makeContext();
    ctx.store.files.put(TENANT_A, makeFile({ stage: "ready-to-sign" }));
    const before = ctx.store.files.get(TENANT_A, "file-maple");
    const result = transitionFile(ctx, cleo, "file-maple", "money-gate", {
      ...ready,
      settlementSignedOff: false,
    });
    expect(result).toEqual({ ok: false, reason: "The settlement has not been signed off" });
    expect(ctx.store.files.get(TENANT_A, "file-maple")).toEqual(before);
    expect(ctx.audit.list(TENANT_A)).toEqual([]);
  });

  it("refuses a missing file, a client, and a user from another tenant", () => {
    const ctx = makeContext();
    ctx.store.files.put(TENANT_A, makeFile());
    expect(transitionFile(ctx, pat, "nope", "requirements", ready)).toEqual({
      ok: false,
      reason: "File not found",
    });
    const client = makeUser({ role: "client", fileId: "file-maple" });
    expect(transitionFile(ctx, client, "file-maple", "requirements", ready)).toMatchObject({
      ok: false,
    });
    const outsider = makeUser({ id: "user-b", tenantId: TENANT_B, role: "manager" });
    expect(transitionFile(ctx, outsider, "file-maple", "requirements", ready)).toEqual({
      ok: false,
      reason: "File not found",
    });
    expect(ctx.store.files.get(TENANT_A, "file-maple")?.stage).toBe("intake");
  });

  it("property: without a reason, a stage is only entered from the stage just before it", () => {
    fc.assert(
      fc.property(fc.constantFrom(...STAGES), fc.constantFrom(...STAGES), (from, to) => {
        const blocked = guardTransition(makeFile({ stage: from }), to, ready);
        return blocked !== null || STAGES.indexOf(to) === STAGES.indexOf(from) + 1;
      }),
    );
  });

  it("property: with an unsigned settlement, money-gate is never reachable from any stage", () => {
    fc.assert(
      fc.property(fc.constantFrom(...STAGES), fc.boolean(), (from, withReason) => {
        const facts = { ...ready, settlementSignedOff: false };
        const options = withReason ? { reason: "rework" } : {};
        return guardTransition(makeFile({ stage: from }), "money-gate", facts, options) !== null;
      }),
    );
  });
});

describe("confirmRequirement lets manual items count", () => {
  it("a confirmed manual requirement resolves", () => {
    const manual = buildChecklist(makeFile()).find((r) => r.documentKind === null);
    expect(manual && confirmRequirement(manual).status).toBe("satisfied");
  });
});
