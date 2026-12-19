import { createDemoRuntime, type DemoRuntime } from "@clearfile/workflows";
import { beforeEach, describe, expect, it } from "vitest";
import type { ActingRole } from "../../lib/acting-user";
import { primeDemo } from "../../lib/demo-prime";
import {
  approveAsActor,
  askForRelease,
  authoriseRelease,
  recordCall,
  verifyInstructions,
} from "./gate-commands";
import { buildGateModel, type GateModel, RE_ENTERED_NOTE } from "./gate-model";
import { buildReleaseList } from "./release-list";

const MAPLE = "file-123-maple";
let rt: DemoRuntime;

beforeEach(async () => {
  rt = createDemoRuntime({ env: {} });
  await primeDemo(rt);
});

function model(id: string, role: ActingRole = "closer"): GateModel {
  const result = buildGateModel(rt, id, rt.actAs(role));
  if (!result.ok) throw new Error(result.reason);
  return result.model;
}

const states = (m: GateModel) => m.steps.map((s) => s.state);

describe("the held First Bank wire on 123 Maple St", () => {
  it("is held, with the seven checks and the two accounts named by their last four digits", () => {
    const m = model(MAPLE);
    expect(m.status).toMatchObject({ tone: "held", label: "Held" });
    expect(m.canRelease).toBe(false);
    expect(m.checks).toHaveLength(7);
    expect(m.checks.map((c) => `${c.id}:${c.chip}`)).toEqual([
      "instructions-locked:Held",
      "instructions-unchanged:Held",
      "routing-number-valid:Passed",
      "call-back-verified:Held",
      "dual-approval:Held",
      "three-way-reconciliation:Passed",
      "cd-clock:Passed",
    ]);
    expect(m.checks[0]).toMatchObject({
      tone: "review",
      nextStep: expect.stringContaining("phone"),
    });
    expect(m.checks[2]).toMatchObject({ tone: "clear", nextStep: null });
    expect(m.instructions.rows).toEqual([
      {
        id: "payee",
        label: "Payee",
        onFile: "Harbor Mortgage Servicing",
        requested: "Harbor Mortgage Servicing",
        differs: false,
        note: null,
      },
      {
        id: "routing",
        label: "Routing",
        onFile: "•••••2461",
        requested: "•••••2461",
        differs: false,
        note: null,
      },
      {
        id: "account",
        label: "Account",
        onFile: "•••9082",
        requested: "•••4417",
        differs: true,
        note: null,
      },
    ]);
    expect(m.instructions).toMatchObject({
      pending: true,
      onFileSource: "Verified by phone, Dec 14, 2026",
      requestedSource: "Email, Dec 16, 2026",
    });
    expect(m.alert?.title).toBe("Harbor Mortgage Servicing sent new wire instructions");
    expect(m.alert?.body).toContain("confirm the change by phone");
    expect(m.phones).toEqual([{ name: "Harbor Mortgage Servicing", phone: "555-010-0142" }]);
    expect(m.payment).toMatchObject({ payee: "Harbor Mortgage Servicing", amount: "$212,438.60" });
  });

  it("never carries a full account or routing number", () => {
    const text = JSON.stringify(model(MAPLE));
    expect(text).not.toMatch(/\d{5,}/);
    expect(text).not.toContain("135792461");
  });

  it("walks the steps in order, and the Release button opens only when the gate does", () => {
    let m = model(MAPLE);
    expect(states(m)).toEqual(["current", "upcoming", "upcoming", "upcoming", "upcoming"]);
    expect(m.actor.authorise).toEqual({ enabled: false, reason: "Every check has to pass first." });
    expect(m.actor.verify.reason).toBe("Record a call to a number on file first.");
    expect(m.actor.approve.reason).toBe("Nobody has asked for this release yet.");

    recordCall(rt, "closer", MAPLE, "555-010-9999", "");
    m = model(MAPLE);
    expect(m.callBack).toEqual({ by: "Cleo Closer", phone: "555-010-9999", counts: false });
    expect(m.checks[3]).toMatchObject({ status: "fail", chip: "Failed", tone: "held" });
    expect(states(m)[0]).toBe("current");

    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    m = model(MAPLE);
    expect(m.callBack?.counts).toBe(true);
    expect(m.actor.callBack.reason).toBe("The call is already recorded.");
    expect(m.actor.verify.enabled).toBe(true);

    verifyInstructions(rt, "closer", MAPLE);
    m = model(MAPLE);
    expect(states(m)).toEqual(["done", "done", "current", "upcoming", "upcoming"]);
    expect(m.alert).toBeNull();
    expect(m.status).toMatchObject({
      tone: "review",
      label: "Needs approvals",
      detail: "Ready to ask for the release.",
    });
    expect(m.actor.verify.reason).toBe("No new instructions are waiting to be verified.");
    expect(m.actor.request.enabled).toBe(true);
    expect(model(MAPLE, "manager").actor.request.enabled).toBe(true);

    askForRelease(rt, "processor", MAPLE);
    m = model(MAPLE, "processor");
    expect(m.approvals).toEqual({
      requestedBy: "Pat Processor",
      required: 2,
      approvers: [],
      voided: [],
      requestGone: null,
    });
    expect(m.actor.request.reason).toBe("A release has already been requested.");
    expect(m.actor.approve.reason).toBe(
      "Pat asked for this release, so Pat cannot approve it. Switch to someone else.",
    );
    expect(m.status.detail).toBe("0 of 2 approvers have approved");

    approveAsActor(rt, "closer", MAPLE);
    m = model(MAPLE, "closer");
    expect(m.actor.approve.reason).toBe("Cleo has already approved.");
    expect(m.approvals.approvers).toEqual(["Cleo Closer"]);
    expect(model(MAPLE, "manager").actor.approve.enabled).toBe(true);
    expect(m.actor.eligibleApprovers).toBe(2);

    approveAsActor(rt, "manager", MAPLE);
    m = model(MAPLE, "manager");
    expect(m.canRelease).toBe(true);
    expect(m.status).toMatchObject({ tone: "clear", label: "Ready to release" });
    expect(m.actor.approve.reason).toBe("Both approvals are in.");
    expect(m.actor.authorise).toEqual({ enabled: true, reason: null });
    expect(model(MAPLE, "processor").actor.authorise.reason).toBe(
      "A processor cannot authorise a release.",
    );
    expect(states(m)).toEqual(["done", "done", "done", "done", "current"]);

    authoriseRelease(rt, "manager", MAPLE);
    m = model(MAPLE, "manager");
    expect(m.authorised).toBe(true);
    expect(m.status).toMatchObject({
      label: "Release authorised",
      detail: "Funds are sent by the bank portal.",
    });
    expect(m.actor.authorise.reason).toBe("This release is already authorised.");
    expect(states(m).every((s) => s === "done")).toBe(true);
  });

  it("says when the preparer is the only one who could authorise, or too few can approve", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "closer", MAPLE);
    const m = model(MAPLE, "closer");
    expect(m.actor.eligibleApprovers).toBe(1);
    expect(m.actor.approve.reason).toContain("cannot approve it");
  });

  it("cannot let a processor approve a release someone else asked for", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "closer", MAPLE);
    expect(model(MAPLE, "processor").actor.approve.reason).toBe(
      "A processor cannot approve a release.",
    );
  });

  it("lists the acting people, with the active one marked", () => {
    const people = model(MAPLE, "manager").actor.people;
    expect(people.map((p) => [p.role, p.active])).toEqual([
      ["processor", false],
      ["closer", false],
      ["manager", true],
    ]);
  });

  it("holds on the first open check when the payee changed without a pending flag", () => {
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state) state.changePending = false;
    expect(model(MAPLE).status).toMatchObject({
      tone: "held",
      detail: expect.stringContaining("phone"),
    });
    expect(model(MAPLE).actor.verify.reason).toBe(
      "No new instructions are waiting to be verified.",
    );
  });
});

describe("a payee that was never verified (the first instructions we ever hold)", () => {
  /** The first payoff letter was read: instructions are requested, nothing has ever been verified. */
  function firstTime(): void {
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state === undefined) throw new Error("no instructions on the demo file");
    state.verified = null;
    state.changePending = false;
    state.changedAt = null;
    state.callBack = null;
  }

  it("can be verified once a call to a number on file is recorded, and not before", () => {
    firstTime();
    expect(model(MAPLE).actor.verify).toEqual({
      enabled: false,
      reason: "Record a call to a number on file first.",
    });
    recordCall(rt, "closer", MAPLE, "555-010-9999", "");
    expect(model(MAPLE).actor.verify.enabled).toBe(false);
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    expect(model(MAPLE).actor.verify).toEqual({ enabled: true, reason: null });
    expect(verifyInstructions(rt, "closer", MAPLE)).toMatchObject({ ok: true });
    const after = model(MAPLE);
    expect(after.checks.filter((c) => c.status === "pass")).toHaveLength(6);
    expect(after.actor.verify.reason).toBe("No new instructions are waiting to be verified.");
  });

  it("stays blocked until it is verified", () => {
    firstTime();
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    const held = model(MAPLE);
    expect(held.canRelease).toBe(false);
    expect(held.checks.find((c) => c.id === "instructions-locked")?.status).toBe("held");
  });

  it("cannot be verified when no instructions were read at all", () => {
    firstTime();
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state) state.requested = null;
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    expect(model(MAPLE).actor.verify.reason).toBe(
      "No new instructions are waiting to be verified.",
    );
  });
});

describe("two people who share a role", () => {
  /** A second closer, added the way a manager adds one in a live office. */
  function addAda() {
    const ada = {
      id: "ada",
      tenantId: rt.ctx.tenantId,
      name: "Ada Closer",
      role: "closer" as const,
    };
    rt.ctx.store.users.put(rt.ctx.tenantId, ada);
    return ada;
  }

  it("each see their own name, abilities and approval, not the first closer's", () => {
    const ada = addAda();
    const cleo = rt.actAs("closer");
    expect(cleo.id).not.toBe(ada.id);
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    approveAsActor(rt, "closer", MAPLE);

    const forCleo = buildGateModel(rt, MAPLE, cleo);
    const forAda = buildGateModel(rt, MAPLE, ada);
    if (!forCleo.ok || !forAda.ok) throw new Error("no model");
    expect(forCleo.model.actor.name).toBe("Cleo Closer");
    expect(forCleo.model.actor.approve.reason).toBe("Cleo has already approved.");
    expect(forAda.model.actor.name).toBe("Ada Closer");
    expect(forAda.model.actor.approve).toEqual({ enabled: true, reason: null });
    expect(forAda.model.actor.people.filter((p) => p.active).map((p) => p.name)).toEqual([
      "Ada Closer",
    ]);
  });

  it("the release list is built for the person given too", () => {
    const ada = addAda();
    expect(buildReleaseList(rt, ada).map((r) => r.address)).toContain("123 Maple St");
  });
});

describe("files with no instructions, and ones the gate cannot read", () => {
  it("waits for instructions on a payoff that has none", () => {
    const m = model("file-77-elm");
    expect(m.status).toMatchObject({ tone: "waiting", label: "Waiting for instructions" });
    expect(m.instructions.rows.map((r) => r.onFile)).toEqual([
      "None verified",
      "None verified",
      "None verified",
    ]);
    expect(m.instructions.rows.map((r) => r.requested)).toEqual([
      "Not received",
      "Not received",
      "Not received",
    ]);
    expect(m.instructions.rows.every((r) => !r.differs)).toBe(true);
    expect(m.instructions).toMatchObject({
      onFileSource: "Nothing verified yet",
      requestedSource: "Payoff letter",
      pending: false,
    });
    expect(m.payment.amount).toBe("unknown");
    expect(m.payment.note).toContain("not been confirmed");
    expect(m.alert).toBeNull();
  });

  it("names no payee on a file with no payoff lender", () => {
    expect(model("file-48-oak").payment.payee).toBe("Payee not known");
  });

  it("names the lender in the alert when a change is pending but the payee is unnamed", () => {
    const oak = rt.ctx.ledger.instructions["file-48-oak"] ?? {
      verified: null,
      requested: null,
      changePending: false,
      changedAt: null,
      callBack: null,
      releaseApprovalId: null,
    };
    rt.ctx.ledger.instructions["file-48-oak"] = { ...oak, changePending: true };
    expect(model("file-48-oak").alert).toBeNull();
    const email = Object.values(rt.ctx.ledger.inbox).find((r) => r.classification.wireChange);
    if (email) rt.ctx.ledger.inbox.extra = { ...email, emailId: "extra", fileId: "file-48-oak" };
    expect(model("file-48-oak").alert?.title).toBe("The payoff lender sent new wire instructions");
  });

  it("skips a lender number it does not have, and uses the newest wire email", () => {
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, MAPLE);
    if (file) {
      rt.ctx.store.files.put(rt.ctx.tenantId, {
        ...file,
        parties: [...file.parties, { role: "lender", name: "No Phone Lender" }],
      });
    }
    const first = Object.values(rt.ctx.ledger.inbox).find((r) => r.classification.wireChange);
    if (first) {
      rt.ctx.ledger.inbox.older = {
        ...first,
        emailId: "older",
        receivedAt: "2026-12-01T00:00:00Z",
      };
      rt.ctx.ledger.inbox.newer = {
        ...first,
        emailId: "newer",
        receivedAt: "2026-12-18T00:00:00Z",
      };
    }
    const m = model(MAPLE);
    expect(m.phones).toHaveLength(1);
    expect(m.instructions.requestedSource).toBe("Email, Dec 18, 2026");
  });

  it("does not count an approval from someone who is no longer in the office, and says so", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    const id = rt.ctx.ledger.instructions[MAPLE]?.releaseApprovalId ?? "";
    const approval = rt.ctx.store.approvals.get(rt.ctx.tenantId, id);
    if (approval) {
      rt.ctx.store.approvals.put(rt.ctx.tenantId, {
        ...approval,
        approvals: [{ userId: "ghost", at: "2026-12-17T09:00:00.000Z" }],
      });
    }
    const m = model(MAPLE);
    expect(m.approvals.approvers).toEqual([]);
    expect(m.approvals.voided).toEqual([
      "An approval no longer counts: the person who gave it is no longer in the office.",
    ]);
    expect(m.steps.find((s) => s.id === "approve")?.detail).toBe("0 of 2 approved.");
    // The next approver is the first that counts, and the release is still short of two.
    approveAsActor(rt, "closer", MAPLE);
    const after = model(MAPLE, "manager");
    expect(after.approvals.approvers).toEqual(["Cleo Closer"]);
    expect(after.canRelease).toBe(false);
    expect(after.actor.approve.enabled).toBe(true);
    expect(after.steps.find((s) => s.id === "approve")?.detail).toBe("1 of 2 approved.");
    approveAsActor(rt, "manager", MAPLE);
    expect(model(MAPLE, "manager").canRelease).toBe(true);
  });

  it("does not show a release whose preparer has gone as requested, and lets it be asked for again", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    approveAsActor(rt, "closer", MAPLE);
    const everyone = new Map(
      rt.ctx.store.users.list(rt.ctx.tenantId).map((u) => [u.id, { ...u, memberSince: 1 }]),
    );
    // Pat has been removed. Cleo's approval is still on Pat's request, which no one else may finish.
    const present = (patSince?: number) => {
      const people = new Map(everyone);
      const pat = rt.actAs("processor");
      if (patSince === undefined) people.delete(pat.id);
      else people.set(pat.id, { ...pat, memberSince: patSince });
      return people;
    };
    rt.ctx.presentPeople = present();
    const m = model(MAPLE, "manager");
    expect(m.approvals.requestedBy).toBeNull();
    expect(m.approvals.approvers).toEqual([]);
    expect(m.approvals.voided).toEqual([]);
    expect(m.approvals.requestGone).toBe(
      "The release request from Pat Processor no longer counts: Pat is no longer in the office, so the release has to be asked for again.",
    );
    expect(m.canRelease).toBe(false);
    expect(m.actor.approve.enabled).toBe(false);
    expect(approveAsActor(rt, "manager", MAPLE)).toMatchObject({
      ok: false,
      message:
        "The person who asked for this release is no longer in the office, so it has to be asked for again",
    });
    // Removed and added again: still not her old request.
    rt.ctx.presentPeople = present(2);
    expect(model(MAPLE, "manager").approvals.requestGone).toContain(
      "Pat was removed and added again since asking",
    );
    // Asking again starts a fresh request, with no approvals carried over.
    expect(askForRelease(rt, "processor", MAPLE).ok).toBe(true);
    const fresh = model(MAPLE, "manager");
    expect(fresh.approvals.requestedBy).toBe("Pat Processor");
    expect(fresh.approvals.voided).toEqual([]);
    expect(fresh.approvals.requestGone).toBeNull();
    expect(fresh.steps.find((s) => s.id === "approve")?.detail).toBe("0 of 2 approved.");
  });

  it("says the account was entered again when the last four match but the whole number does not", () => {
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (!state?.requested) throw new Error("no instructions");
    // Verified and requested end the same, and only the fingerprints say they are different accounts.
    state.verified = {
      ...state.requested,
      verifiedAt: "2026-12-17T09:00:00.000Z",
      fingerprint: "a",
    };
    state.requested = { ...state.requested, fingerprint: "b" };
    const account = () => model(MAPLE).instructions.rows.find((r) => r.id === "account");
    expect(account()).toMatchObject({ differs: true, note: RE_ENTERED_NOTE });
    // The same fingerprint is the same account; one without a fingerprint (a document) cannot say.
    state.requested = { ...state.requested, fingerprint: "a" };
    expect(account()).toMatchObject({ differs: false, note: null });
    delete state.requested.fingerprint;
    expect(account()).toMatchObject({ differs: false, note: null });
  });

  it("voids both approvals when the account changes and is verified again, and says why", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    approveAsActor(rt, "closer", MAPLE);
    approveAsActor(rt, "manager", MAPLE);
    expect(model(MAPLE).canRelease).toBe(true);
    // A new account arrives; a new call is made and the new account is verified.
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (!state?.requested) throw new Error("no instructions");
    state.requested = { ...state.requested, accountNumber: "****7731" };
    state.changePending = true;
    state.changedAt = rt.ctx.deps.now();
    expect(model(MAPLE).canRelease).toBe(false);
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    const m = model(MAPLE, "manager");
    expect(m.checks.filter((c) => c.status !== "pass").map((c) => c.id)).toEqual(["dual-approval"]);
    expect(m.canRelease).toBe(false);
    expect(m.approvals.approvers).toEqual([]);
    expect(m.approvals.voided).toEqual([
      "Cleo Closer's approval no longer counts: Cleo approved different payment instructions, not the ones verified now.",
      "Max Manager's approval no longer counts: Max approved different payment instructions, not the ones verified now.",
    ]);
    expect(m.steps.find((s) => s.id === "approve")?.detail).toBe("0 of 2 approved.");
    expect(m.actor.authorise.enabled).toBe(false);
    expect(m.actor.approve.enabled).toBe(true);
    // Fresh approvals for the new account open it again.
    expect(approveAsActor(rt, "manager", MAPLE).message).toBe(
      "Max Manager approved. 1 of 2 so far.",
    );
    approveAsActor(rt, "closer", MAPLE);
    expect(model(MAPLE, "manager").canRelease).toBe(true);
  });

  it("says why an approval saved before approvals were tied to instructions does not count", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    approveAsActor(rt, "closer", MAPLE);
    const id = rt.ctx.ledger.instructions[MAPLE]?.releaseApprovalId ?? "";
    const approval = rt.ctx.store.approvals.get(rt.ctx.tenantId, id);
    if (!approval) throw new Error("no approval");
    // An older saved approval carries no record of what it approved.
    rt.ctx.store.approvals.put(rt.ctx.tenantId, {
      ...approval,
      approvals: approval.approvals.map(({ userId, at }) => ({ userId, at })),
    });
    const m = model(MAPLE);
    expect(m.approvals.approvers).toEqual([]);
    expect(m.approvals.voided).toEqual([
      "Cleo Closer's approval no longer counts: Cleo approved before approvals were tied to payment instructions, so it has to be given again.",
    ]);
  });

  it("names a person who is no longer in the office as Someone, for the call and the request", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    const state = rt.ctx.ledger.instructions[MAPLE];
    if (state?.callBack) state.callBack = { ...state.callBack, verifiedBy: "ghost" };
    expect(model(MAPLE).callBack?.by).toBe("Someone");
  });

  it("does not count an approval from someone whose role can no longer approve, and names them", () => {
    recordCall(rt, "closer", MAPLE, "555-010-0142", "");
    verifyInstructions(rt, "closer", MAPLE);
    askForRelease(rt, "processor", MAPLE);
    approveAsActor(rt, "closer", MAPLE);
    approveAsActor(rt, "manager", MAPLE);
    expect(model(MAPLE).canRelease).toBe(true);
    const max = rt.actAs("manager");
    rt.ctx.store.users.put(rt.ctx.tenantId, { ...max, role: "processor" });
    const m = model(MAPLE);
    expect(m.canRelease).toBe(false);
    expect(m.approvals.approvers).toEqual(["Cleo Closer"]);
    expect(m.approvals.voided).toEqual([
      "Max Manager's approval no longer counts: Max is now a processor, and a processor cannot approve this.",
    ]);
    // The stored request still says approved, but the screen does not offer to authorise it.
    expect(m.actor.approve.reason).not.toBe("Both approvals are in.");
    expect(m.actor.authorise.enabled).toBe(false);
  });

  it("refuses to build a model for a file that does not exist", () => {
    expect(buildGateModel(rt, "nope", rt.actAs("closer"))).toMatchObject({ ok: false });
  });

  it("shows a failing clock check, not an error, when the clock cannot be computed", () => {
    const facts = rt.ctx.ledger.facts[MAPLE];
    if (facts) facts.cdReceivedOn = "2101-01-01";
    const built = buildGateModel(rt, MAPLE, rt.actAs("closer"));
    expect(built.ok && built.model.checks.find((c) => c.id === "cd-clock")?.status).toBe("fail");
  });
});
