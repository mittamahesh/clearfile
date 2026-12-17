import { describe, expect, it } from "vitest";
import { recordApproval, requestApproval } from "./approvals";
import { makeContext, makeUser, TENANT_A, TENANT_B } from "./testing";

const pat = makeUser();
const cleo = makeUser({ id: "user-cleo", role: "closer" });
const max = makeUser({ id: "user-max", role: "manager" });
const cora = makeUser({ id: "user-cora", role: "closer" });
const subject = { type: "money-release", id: "wire-1" } as const;

describe("dual approval", () => {
  it("needs two distinct approvers, never the requester, and logs each step", () => {
    const ctx = makeContext();
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    const id = req.value.id;

    expect(recordApproval(ctx, pat, id)).toMatchObject({ ok: false });
    const first = recordApproval(ctx, cleo, id);
    expect(first).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(recordApproval(ctx, cleo, id)).toEqual({
      ok: false,
      reason: "You have already approved this",
    });
    const second = recordApproval(ctx, max, id);
    expect(second).toMatchObject({ ok: true, value: { status: "approved" } });
    expect(recordApproval(ctx, cora, id)).toEqual({ ok: false, reason: "Already approved" });

    const events = ctx.audit.list(TENANT_A);
    expect(events.map((e) => e.action)).toEqual([
      "approval.requested",
      "approval.recorded",
      "approval.recorded",
    ]);
    expect(events[2]).toMatchObject({
      actorId: "user-max",
      before: "pending 1/2",
      after: "approved 2/2",
    });
    expect(ctx.audit.verify(TENANT_A)).toEqual({ ok: true });
  });

  it("the requester can never approve their own request, even with the right role", () => {
    const ctx = makeContext();
    const req = requestApproval(ctx, cleo, subject, 1);
    if (!req.ok) throw new Error(req.reason);
    expect(recordApproval(ctx, cleo, req.value.id)).toEqual({
      ok: false,
      reason: "You cannot approve your own request",
    });
    expect(ctx.store.approvals.get(TENANT_A, req.value.id)?.approvals).toEqual([]);
  });

  it("refuses roles without the right to request or approve", () => {
    const ctx = makeContext();
    const client = makeUser({ id: "c", role: "client", fileId: "f" });
    expect(requestApproval(ctx, client, subject, 1)).toMatchObject({ ok: false });
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    const another = makeUser({ id: "user-pia", role: "processor" });
    expect(recordApproval(ctx, another, req.value.id)).toEqual({
      ok: false,
      reason: "A processor cannot approve a money-release",
    });
  });

  it("refuses a bad approver count", () => {
    const ctx = makeContext();
    expect(requestApproval(ctx, pat, subject, 0)).toMatchObject({ ok: false });
    expect(requestApproval(ctx, pat, subject, 1.5)).toMatchObject({ ok: false });
    expect(ctx.audit.list(TENANT_A)).toEqual([]);
  });

  it("another tenant cannot see or approve the request", () => {
    const ctx = makeContext();
    const req = requestApproval(ctx, pat, subject, 1);
    if (!req.ok) throw new Error(req.reason);
    const outsider = makeUser({ id: "user-b", tenantId: TENANT_B, role: "manager" });
    expect(recordApproval(ctx, outsider, req.value.id)).toEqual({
      ok: false,
      reason: "Approval request not found",
    });
    expect(ctx.audit.list(TENANT_B)).toEqual([]);
  });

  it("covers each subject type's permission mapping", () => {
    const ctx = makeContext();
    for (const type of ["draft", "waiver", "settlement"] as const) {
      const r = requestApproval(ctx, pat, { type, id: "x" }, 1);
      expect(r.ok).toBe(true);
    }
  });
});
