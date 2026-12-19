import { type PaymentInstructions, UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { fixtureMail } from "./adapters";
import {
  approveRelease,
  buildReleaseInput,
  evaluateFileRelease,
  recordCallBack,
  requestRelease,
  verifyNewInstructions,
} from "./money";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { createDemoRuntime } from "./runtime";

const MAPLE = "file-123-maple";

async function withWireChange() {
  const rt = createDemoRuntime({ env: {} });
  await processInbound(rt.ctx, fixtureMail("email-maple-wire-change"), rt.transport);
  await processDocument(rt.ctx, "doc-wire-maple-changed", rt.transport);
  return rt;
}

const gate = (rt: ReturnType<typeof createDemoRuntime>, id = MAPLE) => {
  const r = evaluateFileRelease(rt.ctx, id);
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("the money gate for a file", () => {
  it("holds the changed wire: 4417 asked for, 9082 verified", async () => {
    const value = gate(await withWireChange());
    expect(value.decision.canRelease).toBe(false);
    const status = Object.fromEntries(value.decision.checks.map((c) => [c.name, c.status]));
    expect(status).toMatchObject({
      "instructions-locked": "held",
      "instructions-unchanged": "held",
      "call-back-verified": "held",
      "dual-approval": "held",
      "routing-number-valid": "pass",
    });
    expect(value.open.map((o) => o.nextStep).every((s) => s.length > 10)).toBe(true);
  });

  it("is also locked before any change: nothing is released without a call-back and two approvers", () => {
    const rt = createDemoRuntime({ env: {} });
    const value = gate(rt);
    expect(value.decision.canRelease).toBe(false);
    expect(value.requestedLastFour).toBe("9082");
    expect(value.open.map((o) => o.check.name)).toEqual(["call-back-verified", "dual-approval"]);
  });

  it("fails closed on an unknown file, and passes a smudged change on blank", async () => {
    const rt = await withWireChange();
    expect(evaluateFileRelease(rt.ctx, "nope")).toEqual({ ok: false, reason: "File not found" });
    expect(buildReleaseInput(rt.ctx, "nope").ok).toBe(false);
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state) state.requested = null;
    const blank = buildReleaseInput(rt.ctx, MAPLE);
    expect(blank.ok && blank.value.requested.routingNumber).toBe("");
    expect(gate(rt).decision.checks.find((c) => c.name === "routing-number-valid")?.status).toBe(
      "fail",
    );
  });

  it("gives the gate no closing date, so the clock fails, while the closing date is unknown", async () => {
    const rt = await withWireChange();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, MAPLE);
    if (!file) throw new Error("seed missing");
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, closingDate: UNKNOWN_CLOSING_DATE });
    const input = buildReleaseInput(rt.ctx, MAPLE);
    expect(input.ok && input.value.consummationOn).toBeNull();
    const result = evaluateFileRelease(rt.ctx, MAPLE);
    expect(result.ok && result.value.decision.canRelease).toBe(false);
    expect(
      result.ok && result.value.decision.checks.find((c) => c.name === "cd-clock")?.status,
    ).not.toBe("pass");
  });

  it("fails closed when the closing clock cannot be worked out", async () => {
    const rt = await withWireChange();
    const facts = rt.ctx.ledger.facts[MAPLE];
    if (facts) facts.cdReceivedOn = "2101-01-01";
    const result = evaluateFileRelease(rt.ctx, MAPLE);
    expect(result.ok && result.value.decision.canRelease).toBe(false);
    expect(
      result.ok && result.value.decision.checks.find((c) => c.name === "cd-clock")?.status,
    ).toBe("fail");
  });

  it("treats a file with nothing verified as held", () => {
    const rt = createDemoRuntime({ env: {} });
    const value = gate(rt, "file-77-elm");
    expect(value.decision.canRelease).toBe(false);
    expect(value.verifiedLastFour).toBeNull();
    expect(value.decision.checks[0]?.status).toBe("held");
  });
});

describe("call-back, verification and approval", () => {
  it("turns the change releasable only through a call, a verification and two other approvers", async () => {
    const rt = await withWireChange();
    const [pat, cleo, max] = [rt.actAs("processor"), rt.actAs("closer"), rt.actAs("manager")];
    expect(verifyNewInstructions(rt.ctx, cleo, MAPLE)).toEqual({
      ok: false,
      reason: "No call-back has been recorded",
    });
    expect(recordCallBack(rt.ctx, cleo, MAPLE, "555-010-0142").ok).toBe(true);
    const verified = verifyNewInstructions(rt.ctx, cleo, MAPLE);
    expect(verified.ok && verified.value.accountNumber).toBe("****4417");
    expect(requestRelease(rt.ctx, pat, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(false);
    expect(approveRelease(rt.ctx, cleo, MAPLE).ok).toBe(true);
    expect(approveRelease(rt.ctx, cleo, MAPLE)).toEqual({
      ok: false,
      reason: "You have already approved this",
    });
    expect(approveRelease(rt.ctx, max, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(true);
    expect(rt.ctx.ledger.instructions[MAPLE]).toMatchObject({ changePending: false });
  });

  it("does not let an approval from a person who was removed count toward the two", async () => {
    const rt = await withWireChange();
    const [pat, cleo, max] = [rt.actAs("processor"), rt.actAs("closer"), rt.actAs("manager")];
    // Ada approved and was then removed: the office no longer has her, so her yes is not passed on.
    const ada = {
      id: "user-ada",
      tenantId: rt.ctx.tenantId,
      name: "Ada Closer",
      role: "closer",
    } as const;
    recordCallBack(rt.ctx, cleo, MAPLE, "555-010-0142");
    verifyNewInstructions(rt.ctx, cleo, MAPLE);
    requestRelease(rt.ctx, pat, MAPLE);
    expect(approveRelease(rt.ctx, ada, MAPLE).ok).toBe(true);
    const dual = () => gate(rt).decision.checks.find((c) => c.name === "dual-approval");
    expect(dual()).toMatchObject({ status: "held", detail: "0 of 2 approvers have approved" });
    expect(approveRelease(rt.ctx, cleo, MAPLE).ok).toBe(true);
    expect(dual()).toMatchObject({ status: "held", detail: "1 of 2 approvers have approved" });
    expect(gate(rt).decision.canRelease).toBe(false);
    expect(approveRelease(rt.ctx, max, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(true);
  });

  it("writes the audit line from the same comparison as the gate, whatever the number's spelling", async () => {
    const rt = await withWireChange();
    const cleo = rt.actAs("closer");
    const lines = () =>
      rt.ctx.audit
        .list(rt.ctx.tenantId)
        .filter((e) => e.action === "money.call-back-recorded")
        .map((e) => e.after);
    // The number on file is 555-010-0142. Each of these is that number, typed differently.
    for (const typed of ["555-010-0142", "(555) 010-0142", "555 010 0142", "5550100142"]) {
      recordCallBack(rt.ctx, cleo, MAPLE, typed);
      const gateSays = gate(rt).decision.checks.find((c) => c.name === "call-back-verified");
      expect(gateSays?.status, typed).toBe("pass");
    }
    expect(lines()).toEqual(Array(4).fill("called a number on file"));
    recordCallBack(rt.ctx, cleo, MAPLE, "(555) 010-9999");
    expect(lines().at(-1)).toBe("called a number that is NOT on file");
    expect(gate(rt).decision.checks.find((c) => c.name === "call-back-verified")?.status).toBe(
      "fail",
    );
  });

  it("voids both approvals when the account changes, until the new instructions are approved again", async () => {
    const rt = await withWireChange();
    const [pat, cleo, max] = [rt.actAs("processor"), rt.actAs("closer"), rt.actAs("manager")];
    recordCallBack(rt.ctx, cleo, MAPLE, "555-010-0142");
    verifyNewInstructions(rt.ctx, cleo, MAPLE);
    requestRelease(rt.ctx, pat, MAPLE);
    approveRelease(rt.ctx, cleo, MAPLE);
    approveRelease(rt.ctx, max, MAPLE);
    expect(gate(rt).decision.canRelease).toBe(true);

    // A new account arrives. A new call is recorded and the new account is verified.
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state === undefined) throw new Error("no instructions");
    state.requested = { ...(state.requested as PaymentInstructions), accountNumber: "****7731" };
    state.changePending = true;
    state.changedAt = rt.ctx.deps.now();
    expect(gate(rt).decision.canRelease).toBe(false);
    recordCallBack(rt.ctx, cleo, MAPLE, "555-010-0142");
    expect(verifyNewInstructions(rt.ctx, cleo, MAPLE).ok).toBe(true);

    // Everything else passes again, but the two approvals were for the old account.
    const dual = () => gate(rt).decision.checks.find((c) => c.name === "dual-approval");
    expect(gate(rt).open.map((o) => o.check.name)).toEqual(["dual-approval"]);
    expect(dual()).toMatchObject({ status: "held", detail: "0 of 2 approvers have approved" });
    expect(gate(rt).decision.canRelease).toBe(false);

    // Fresh approvals, for the new account, open it again. One is not enough.
    expect(approveRelease(rt.ctx, cleo, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(false);
    expect(approveRelease(rt.ctx, cleo, MAPLE)).toEqual({
      ok: false,
      reason: "You have already approved this",
    });
    expect(approveRelease(rt.ctx, max, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(true);
  });

  it("does not let others finish a release whose preparer was removed, or removed and added again", async () => {
    const rt = await withWireChange();
    const [pat, cleo, max] = [rt.actAs("processor"), rt.actAs("closer"), rt.actAs("manager")];
    const present = (patSince?: number) =>
      new Map([
        [pat.id, { ...pat, ...(patSince === undefined ? {} : { memberSince: patSince }) }],
        [cleo.id, { ...cleo, memberSince: 1 }],
        [max.id, { ...max, memberSince: 1 }],
      ]);
    rt.ctx.presentPeople = present(1);
    recordCallBack(rt.ctx, cleo, MAPLE, "555-010-0142");
    verifyNewInstructions(rt.ctx, cleo, MAPLE);
    requestRelease(rt.ctx, pat, MAPLE);
    approveRelease(rt.ctx, cleo, MAPLE);
    expect(gate(rt).decision.canRelease).toBe(false);
    const oldRequest = rt.ctx.ledger.instructions[MAPLE]?.releaseApprovalId;

    // Pat is removed after Cleo approved, and before Max does: Max cannot finish Pat's request.
    rt.ctx.presentPeople = new Map([...present(1)].filter(([id]) => id !== pat.id));
    const refusal = {
      ok: false,
      reason:
        "The person who asked for this release is no longer in the office, so it has to be asked for again",
    };
    expect(approveRelease(rt.ctx, max, MAPLE)).toEqual(refusal);
    expect(gate(rt).decision.checks.find((c) => c.name === "dual-approval")?.status).toBe("held");
    expect(gate(rt).decision.canRelease).toBe(false);
    expect(buildReleaseInput(rt.ctx, MAPLE)).toMatchObject({
      ok: true,
      value: { preparedBy: "release-not-requested", approvals: [] },
    });

    // Added again later with the same email: the same id, a new time. Still not her old request.
    rt.ctx.presentPeople = present(2);
    expect(approveRelease(rt.ctx, max, MAPLE)).toEqual(refusal);
    expect(gate(rt).decision.canRelease).toBe(false);

    // Asked for again by someone who is in the office: a fresh request needs two fresh approvals.
    expect(requestRelease(rt.ctx, pat, MAPLE).ok).toBe(true);
    expect(rt.ctx.ledger.instructions[MAPLE]?.releaseApprovalId).not.toBe(oldRequest);
    expect(gate(rt).decision.checks.find((c) => c.name === "dual-approval")?.detail).toBe(
      "0 of 2 approvers have approved",
    );
    expect(approveRelease(rt.ctx, cleo, MAPLE).ok).toBe(true);
    expect(approveRelease(rt.ctx, max, MAPLE).ok).toBe(true);
    expect(gate(rt).decision.canRelease).toBe(true);
  });

  it("will not take an approval while nothing is verified", async () => {
    const rt = await withWireChange();
    const [pat, max] = [rt.actAs("processor"), rt.actAs("manager")];
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state === undefined) throw new Error("no instructions");
    requestRelease(rt.ctx, pat, MAPLE);
    state.verified = null;
    expect(approveRelease(rt.ctx, max, MAPLE)).toEqual({
      ok: false,
      reason: "No payment instructions are verified yet",
    });
    expect(gate(rt).decision.checks.find((c) => c.name === "dual-approval")?.status).toBe("held");
  });

  it("will not count a call to a number that is not on the file", async () => {
    const rt = await withWireChange();
    const cleo = rt.actAs("closer");
    recordCallBack(rt.ctx, cleo, MAPLE, "555-010-9999");
    expect(verifyNewInstructions(rt.ctx, cleo, MAPLE).ok).toBe(false);
    expect(gate(rt).decision.checks.find((c) => c.name === "call-back-verified")?.status).toBe(
      "fail",
    );
  });

  it("refuses the wrong people and unknown files", async () => {
    const rt = await withWireChange();
    const [pat, cleo, client] = [rt.actAs("processor"), rt.actAs("closer"), rt.users.client];
    expect(recordCallBack(rt.ctx, client, MAPLE, "555-010-0142").ok).toBe(false);
    expect(recordCallBack(rt.ctx, cleo, "nope", "555-010-0142").ok).toBe(false);
    expect(verifyNewInstructions(rt.ctx, client, MAPLE).ok).toBe(false);
    expect(requestRelease(rt.ctx, pat, "nope").ok).toBe(false);
    expect(requestRelease(rt.ctx, client, MAPLE).ok).toBe(false);
    expect(approveRelease(rt.ctx, cleo, MAPLE)).toEqual({
      ok: false,
      reason: "No release has been requested",
    });
    expect(approveRelease(rt.ctx, cleo, "nope")).toEqual({
      ok: false,
      reason: "No release has been requested",
    });
  });

  it("will not verify instructions that were never read", async () => {
    const rt = createDemoRuntime({ env: {} });
    expect(verifyNewInstructions(rt.ctx, rt.actAs("closer"), MAPLE)).toEqual({
      ok: false,
      reason: "There are no readable instructions to verify",
    });
  });
});
