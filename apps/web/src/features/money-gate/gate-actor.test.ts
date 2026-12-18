import type { Approval, CheckName, GateCheck, User } from "@clearfile/core";
import type { FileRelease } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { buildActor } from "./gate-actor";

const user = (id: string, role: User["role"], name = `${id} Person`): User => ({
  id,
  tenantId: "t",
  name,
  role,
});
const pat = user("pat", "processor", "Pat Processor");
const cleo = user("cleo", "closer", "Cleo Closer");
const max = user("max", "manager", "Max Manager");
const client = user("c", "client");
const users = [pat, cleo, max, client];

const everyone = () => true;
const nobody = () => false;

function gate(open: CheckName[] = []): FileRelease {
  const names: CheckName[] = [
    "instructions-locked",
    "instructions-unchanged",
    "routing-number-valid",
    "call-back-verified",
    "dual-approval",
    "three-way-reconciliation",
    "cd-clock",
  ];
  const checks: GateCheck[] = names.map((name) => ({
    name,
    status: open.includes(name) ? "held" : "pass",
    detail: name,
  }));
  return {
    fileId: "f",
    decision: { canRelease: open.length === 0, checks },
    open: checks
      .filter((c) => c.status !== "pass")
      .map((check) => ({ check, nextStep: `do ${check.name}` })),
    requestedLastFour: "4417",
    verifiedLastFour: "9082",
  };
}

const approval = (
  requestedBy: string,
  approvers: string[],
  status: Approval["status"],
): Approval => ({
  id: "a",
  tenantId: "t",
  subject: { type: "money-release", id: "release:f" },
  requestedBy,
  requiredApprovers: 2,
  approvals: approvers.map((userId) => ({ userId, at: "2026-12-17T09:00:00.000Z" })),
  status,
});

const base = { users, approval: undefined, authorised: false, pending: true, can: everyone };

describe("buildActor, a person who may do nothing", () => {
  it("is told what each role cannot do", () => {
    const actor = buildActor({ ...base, user: client, gate: gate(["dual-approval"]), can: nobody });
    expect(actor.callBack.reason).toBe("A client cannot record call-backs.");
    expect(actor.verify.reason).toBe("A client cannot verify payment instructions.");
    expect(actor.request.reason).toBe("A client cannot ask for a release.");
    const asked = buildActor({
      ...base,
      user: client,
      gate: gate(["dual-approval"]),
      approval: approval("pat", [], "pending"),
      can: nobody,
    });
    expect(asked.approve.reason).toBe("A client cannot approve a release.");
    const ready = buildActor({ ...base, user: client, gate: gate(), can: nobody });
    expect(ready.authorise.reason).toBe("A client cannot authorise a release.");
    expect(ready.eligibleApprovers).toBe(0);
  });
});

describe("buildActor, the person who prepared the release", () => {
  it("can neither approve nor authorise it", () => {
    const actor = buildActor({
      ...base,
      user: cleo,
      gate: gate(),
      approval: approval("cleo", ["max", "pat"], "approved"),
    });
    expect(actor.approve.reason).toBe("Both approvals are in.");
    expect(actor.authorise.reason).toBe(
      "Cleo prepared this release, so someone else has to authorise it.",
    );
    expect(actor.eligibleApprovers).toBe(3);
  });

  it("lists everyone who can act, and leaves out a client", () => {
    const actor = buildActor({ ...base, user: max, gate: gate() });
    expect(actor.people.map((p) => p.role)).toEqual(["processor", "closer", "manager"]);
    expect(actor.people.find((p) => p.active)?.name).toBe("Max Manager");
  });
});

describe("buildActor, what is open", () => {
  it("lets a request go ahead only when nothing but approvals is open", () => {
    const only = buildActor({ ...base, user: pat, gate: gate(["dual-approval"]), pending: false });
    expect(only.request.enabled).toBe(true);
    const more = buildActor({
      ...base,
      user: pat,
      gate: gate(["call-back-verified", "dual-approval"]),
    });
    expect(more.request.reason).toBe("do call-back-verified");
  });

  it("will not approve twice or before a request", () => {
    expect(buildActor({ ...base, user: max, gate: gate(["dual-approval"]) }).approve.reason).toBe(
      "Nobody has asked for this release yet.",
    );
    const twice = buildActor({
      ...base,
      user: max,
      gate: gate(["dual-approval"]),
      approval: approval("pat", ["max"], "pending"),
    });
    expect(twice.approve.reason).toBe("Max has already approved.");
  });
});
