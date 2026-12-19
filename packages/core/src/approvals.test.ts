import { describe, expect, it } from "vitest";
import {
  approvalBlocker,
  memberSinceOf,
  recordApproval,
  requestApproval,
  requestStanding,
  standingApprovals,
} from "./approvals";
import type { User } from "./schemas";
import { makeContext, makeUser, TENANT_A, TENANT_B } from "./testing";

const pat = makeUser();
const cleo = makeUser({ id: "user-cleo", role: "closer" });
const max = makeUser({ id: "user-max", role: "manager" });
const cora = makeUser({ id: "user-cora", role: "closer" });
const subject = { type: "money-release", id: "wire-1" } as const;

/** An office where these people are all in, as the live workspace has them. */
function officeWith(...people: User[]) {
  const ctx = makeContext();
  for (const person of people) ctx.store.users.put(TENANT_A, person);
  return ctx;
}

describe("dual approval", () => {
  it("needs two distinct approvers, never the requester, and logs each step", () => {
    const ctx = officeWith(pat, cleo, max, cora);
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

describe("an approval only counts while the person may still give it", () => {
  function asked(ctx: ReturnType<typeof makeContext>): string {
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    return req.value.id;
  }
  const stored = (ctx: ReturnType<typeof makeContext>, id: string) => {
    const found = ctx.store.approvals.get(TENANT_A, id);
    if (found === undefined) throw new Error("no approval");
    return found;
  };

  it("does not count a person who has been removed, so two approvals never come from one body", () => {
    // Cleo approves, then she is removed from the office (she is no longer in the store).
    const ctx = officeWith(pat, max, cora);
    const id = asked(ctx);
    expect(recordApproval(ctx, cleo, id)).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(standingApprovals(ctx, stored(ctx, id))).toEqual({
      counting: [],
      voided: [{ userId: "user-cleo", reason: "{who} is no longer in the office" }],
    });
    // Max approves: one counting approval, not two. The request is still open.
    const second = recordApproval(ctx, max, id);
    expect(second).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(standingApprovals(ctx, stored(ctx, id)).counting.map((a) => a.userId)).toEqual([
      "user-max",
    ]);
    // A third, current person can still approve, and then it is approved.
    expect(recordApproval(ctx, cora, id)).toMatchObject({
      ok: true,
      value: { status: "approved" },
    });
    const events = ctx.audit.list(TENANT_A).map((e) => `${e.before} -> ${e.after}`);
    expect(events.slice(1)).toEqual([
      "pending 0/2 -> pending 1/2",
      "pending 0/2 -> pending 1/2",
      "pending 1/2 -> approved 2/2",
    ]);
  });

  it("does not count a person whose role can no longer approve", () => {
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id);
    ctx.store.users.put(TENANT_A, { ...cleo, role: "processor" });
    expect(standingApprovals(ctx, stored(ctx, id))).toEqual({
      counting: [],
      voided: [
        {
          userId: "user-cleo",
          reason: "{who} is now a processor, and a processor cannot approve this",
        },
      ],
    });
    expect(recordApproval(ctx, max, id)).toMatchObject({ ok: true, value: { status: "pending" } });
  });

  it("uses the people who may act now when the office knows them, not the store's old records", () => {
    // The store still holds Cleo and Max (the trail names them), but only Max may act now.
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id);
    ctx.presentPeople = new Map([[max.id, max]]);
    expect(standingApprovals(ctx, stored(ctx, id))).toEqual({
      counting: [],
      voided: [{ userId: "user-cleo", reason: "{who} is no longer in the office" }],
    });
    // Their role in the directory is the one that counts, even if the store says otherwise.
    ctx.presentPeople = new Map([[cleo.id, { ...cleo, role: "processor" }]]);
    expect(standingApprovals(ctx, stored(ctx, id)).voided[0]?.reason).toBe(
      "{who} is now a processor, and a processor cannot approve this",
    );
    ctx.presentPeople = new Map([[cleo.id, cleo]]);
    expect(standingApprovals(ctx, stored(ctx, id)).counting).toHaveLength(1);
  });

  it("counts everyone who is still in and allowed", () => {
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id);
    recordApproval(ctx, max, id);
    expect(standingApprovals(ctx, stored(ctx, id))).toMatchObject({ voided: [] });
    expect(standingApprovals(ctx, stored(ctx, id)).counting).toHaveLength(2);
  });

  it("an approval is not 'already approved' once an approver stops counting", () => {
    const ctx = officeWith(pat, cleo, max, cora);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id);
    recordApproval(ctx, max, id);
    expect(stored(ctx, id).status).toBe("approved");
    // Max is removed afterwards: the stored status is stale, and a new approver is let in.
    const after = officeWith(pat, cleo, cora);
    after.store.approvals.put(TENANT_A, stored(ctx, id));
    expect(recordApproval(after, cora, id)).toMatchObject({
      ok: true,
      value: { status: "approved" },
    });
  });
});

describe("an approval tied to what was approved", () => {
  const key = "instructions-a";
  const asked = (ctx: ReturnType<typeof makeContext>): string => {
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    return req.value.id;
  };
  const stored = (ctx: ReturnType<typeof makeContext>, id: string) => {
    const found = ctx.store.approvals.get(TENANT_A, id);
    if (found === undefined) throw new Error("no approval");
    return found;
  };

  it("records what each person approved, and counts only approvals for the same thing", () => {
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id, key);
    recordApproval(ctx, max, id, key);
    expect(stored(ctx, id).approvals.map((a) => a.instructions)).toEqual([key, key]);
    expect(standingApprovals(ctx, stored(ctx, id), key).counting).toHaveLength(2);
    // The thing changed: nobody's approval counts any more, and each says why.
    expect(standingApprovals(ctx, stored(ctx, id), "instructions-b")).toEqual({
      counting: [],
      voided: [
        {
          userId: "user-cleo",
          reason: "{who} approved different payment instructions, not the ones verified now",
        },
        {
          userId: "user-max",
          reason: "{who} approved different payment instructions, not the ones verified now",
        },
      ],
    });
    // Asked without a binding, an approval is not tied to anything.
    expect(standingApprovals(ctx, stored(ctx, id)).counting).toHaveLength(2);
  });

  it("lets a person approve again for the new thing, replacing their earlier approval", () => {
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id, key);
    recordApproval(ctx, max, id, key);
    expect(recordApproval(ctx, cleo, id, "instructions-b")).toMatchObject({
      ok: true,
      value: { status: "pending" },
    });
    expect(stored(ctx, id).approvals.map((a) => [a.userId, a.instructions])).toEqual([
      ["user-max", key],
      ["user-cleo", "instructions-b"],
    ]);
    // The same person cannot approve the same thing twice, and two people are still needed.
    expect(recordApproval(ctx, cleo, id, "instructions-b")).toEqual({
      ok: false,
      reason: "You have already approved this",
    });
    expect(recordApproval(ctx, max, id, "instructions-b")).toMatchObject({
      ok: true,
      value: { status: "approved" },
    });
    expect(ctx.audit.list(TENANT_A).at(-1)).toMatchObject({
      before: "pending 1/2",
      after: "approved 2/2",
    });
  });

  it("never counts an approval that carries no record of what it approved", () => {
    const ctx = officeWith(pat, cleo, max);
    const id = asked(ctx);
    recordApproval(ctx, cleo, id);
    expect(standingApprovals(ctx, stored(ctx, id), key).counting).toEqual([]);
    expect(standingApprovals(ctx, stored(ctx, id), "").counting).toEqual([]);
    // It says why, in its own words: this one was not wrong, it just predates the rule.
    expect(standingApprovals(ctx, stored(ctx, id), key).voided).toEqual([
      {
        userId: "user-cleo",
        reason:
          "{who} approved before approvals were tied to payment instructions, so it has to be given again",
      },
    ]);
  });
});

describe("approvalBlocker", () => {
  const draft = { type: "draft", id: "d1" } as const;
  const client = makeUser({ id: "user-client", role: "client" });

  it("says what would refuse the approval, in the words the steps use, and writes nothing", () => {
    const ctx = makeContext();
    expect(approvalBlocker(pat, cleo, draft.type)).toBeNull();
    expect(approvalBlocker(pat, pat, draft.type)).toBe("You cannot approve your own request");
    expect(approvalBlocker(client, cleo, draft.type)).toBe(
      "A client cannot request approval of a draft",
    );
    expect(approvalBlocker(pat, client, draft.type)).toBe("A client cannot approve a draft");
    // A subject only a closer may approve.
    expect(approvalBlocker(pat, pat, "waiver")).toBe("A processor cannot approve a waiver");
    expect(ctx.audit.list(TENANT_A)).toEqual([]);
  });

  it("agrees with what the steps then do", () => {
    for (const requester of [pat, cleo, max, client]) {
      for (const approver of [pat, cleo, max, client]) {
        const ctx = officeWith(pat, cleo, max, client);
        const blocked = approvalBlocker(requester, approver, draft.type);
        const asked = requestApproval(ctx, requester, draft, 1);
        if (!asked.ok) {
          expect(blocked).toBe(asked.reason);
          continue;
        }
        const recorded = recordApproval(ctx, approver, asked.value.id);
        expect(blocked === null, `${requester.role} asks, ${approver.role} approves`).toBe(
          recorded.ok,
        );
        if (!recorded.ok) expect(blocked).toBe(recorded.reason);
      }
    }
  });
});

describe("a person who is removed and added again", () => {
  const at = (since: number | undefined, who: User = cleo) => ({
    ...who,
    ...(since === undefined ? {} : { memberSince: since }),
  });
  const stored = (ctx: ReturnType<typeof makeContext>, id: string) => {
    const found = ctx.store.approvals.get(TENANT_A, id);
    if (found === undefined) throw new Error("no approval");
    return found;
  };

  it("does not get an earlier approval back: it records when the approver was added", () => {
    const ctx = officeWith(pat, cleo, max);
    ctx.presentPeople = new Map([
      [pat.id, at(1, pat)],
      [cleo.id, at(10)],
      [max.id, at(1, max)],
    ]);
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    recordApproval(ctx, cleo, req.value.id);
    expect(stored(ctx, req.value.id).approvals[0]?.memberSince).toBe(10);
    expect(standingApprovals(ctx, stored(ctx, req.value.id)).counting).toHaveLength(1);
    // Removed and added again: the same id, added at a later time.
    ctx.presentPeople = new Map([
      [pat.id, at(1, pat)],
      [cleo.id, at(20)],
    ]);
    expect(standingApprovals(ctx, stored(ctx, req.value.id))).toEqual({
      counting: [],
      voided: [
        {
          userId: "user-cleo",
          reason: "{who} was removed and added again since approving, so it has to be given again",
        },
      ],
    });
    // She can approve again, and that one counts and replaces the old one.
    expect(recordApproval(ctx, cleo, req.value.id)).toMatchObject({ ok: true });
    expect(stored(ctx, req.value.id).approvals.map((a) => a.memberSince)).toEqual([20]);
    expect(standingApprovals(ctx, stored(ctx, req.value.id)).counting).toHaveLength(1);
  });

  it("never counts an approval that records no time for a person who has one now (fail closed)", () => {
    const ctx = officeWith(pat, cleo);
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    recordApproval(ctx, cleo, req.value.id);
    ctx.presentPeople = new Map([[cleo.id, at(10)]]);
    expect(standingApprovals(ctx, stored(ctx, req.value.id)).counting).toEqual([]);
    // A person nobody can remove in the app has no time, then or now.
    ctx.presentPeople = new Map([[cleo.id, at(undefined)]]);
    expect(standingApprovals(ctx, stored(ctx, req.value.id)).counting).toHaveLength(1);
    expect(memberSinceOf(ctx, cleo.id)).toBeUndefined();
    expect(memberSinceOf(ctx, "user-nobody")).toBeUndefined();
  });

  it("a request only stands while the person who asked is the same person who is in the office", () => {
    const ctx = officeWith(pat, cleo, max);
    ctx.presentPeople = new Map([[pat.id, at(5, pat)]]);
    const req = requestApproval(ctx, pat, subject, 2);
    if (!req.ok) throw new Error(req.reason);
    expect(stored(ctx, req.value.id).requestedBySince).toBe(5);
    expect(requestStanding(ctx, stored(ctx, req.value.id))).toEqual({ stands: true });
    ctx.presentPeople = new Map([[cleo.id, at(1)]]);
    expect(requestStanding(ctx, stored(ctx, req.value.id))).toEqual({
      stands: false,
      reason: "{who} is no longer in the office",
    });
    ctx.presentPeople = new Map([[pat.id, at(9, pat)]]);
    expect(requestStanding(ctx, stored(ctx, req.value.id))).toEqual({
      stands: false,
      reason: "{who} was removed and added again since asking",
    });
    // Without a directory the store's people are the office (the demo): only a missing person fails.
    delete ctx.presentPeople;
    expect(requestStanding(ctx, stored(ctx, req.value.id))).toEqual({ stands: true });
    const bare = makeContext();
    bare.store.approvals.put(TENANT_A, stored(ctx, req.value.id));
    expect(requestStanding(bare, stored(ctx, req.value.id))).toMatchObject({ stands: false });
  });
});
