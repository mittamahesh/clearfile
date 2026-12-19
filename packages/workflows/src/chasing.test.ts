import { buildDraftRequest, RecordedTransport } from "@clearfile/ai";
import { UNKNOWN_CLOSING_DATE } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import {
  approveAndMarkSent,
  approveDraftOnly,
  buildChaseContext,
  chaseLevelFor,
  contactKeyFor,
  openDrafts,
  runChasing,
} from "./chasing";
import { createDemoRuntime } from "./runtime";
import { DEMO_NOW } from "./seed-data";
import { OutboxSender } from "./sender";

const MAPLE_HOA = "file-123-maple:hoa-letter";
const empty = () => new RecordedTransport();

describe("chase levels", () => {
  it("rise with lateness: nudge, second request, escalate", () => {
    expect([-2, 0, 3].map(chaseLevelFor)).toEqual([1, 1, 1]);
    expect([4, 10].map(chaseLevelFor)).toEqual([2, 2]);
    expect([11, 30].map(chaseLevelFor)).toEqual([3, 3]);
  });

  it("sends each document request to whoever holds it", () => {
    const req = (code: string) => ({ code }) as Parameters<typeof contactKeyFor>[0];
    expect(contactKeyFor(req("hoa-letter"))).toBe("hoa");
    expect(contactKeyFor(req("payoff-letter"))).toBe("payoffLender");
    expect(contactKeyFor(req("commitment"))).toBe("titlePlant");
    expect(contactKeyFor(req("closing-disclosure"))).toBe("lender");
    expect(contactKeyFor(req("purchase-contract"))).toBe("agent");
  });
});

describe("a chase for a file with no closing date", () => {
  it("says the date is not set at every level, and never prints the placeholder", () => {
    const rt = createDemoRuntime({ env: {} });
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple");
    const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, MAPLE_HOA);
    if (!file || !req) throw new Error("seed missing");
    const undated = { ...file, closingDate: UNKNOWN_CLOSING_DATE };
    for (const level of [1, 2, 3] as const) {
      const context = buildChaseContext(rt.ctx, undated, req, level, DEMO_NOW, rt.users.processor);
      if (!context) throw new Error("no contact");
      const text = [...context.facts, context.ask].join("\n");
      expect(text).not.toContain("2099");
      expect(text).not.toContain("Dec 31");
      if (level > 1) expect(text).toContain("closing date is not set yet");
    }
    const dated = buildChaseContext(rt.ctx, file, req, 2, DEMO_NOW, rt.users.processor);
    expect(dated?.facts).toContain(`Closing: ${file.closingDate}`);
    expect(dated?.ask).toContain("Closing is ");
  });
});

describe("runChasing", () => {
  it("drafts for overdue and due-soon requirements only, and skips manual ones", async () => {
    const rt = createDemoRuntime({ env: {} });
    const made = await runChasing(rt.ctx, DEMO_NOW, empty());
    const ids = made.map((m) => m.requirementId);
    expect(ids).toContain(MAPLE_HOA);
    expect(ids.some((id) => id.endsWith("closing-attendees"))).toBe(false);
    // Elm's payoff is not due for six days, so it waits.
    expect(ids).not.toContain("file-77-elm:payoff-letter");
    expect(made.every((m) => m.source === "template")).toBe(true);
    expect(openDrafts(rt.ctx).every((d) => d.status === "draft")).toBe(true);
  });

  it("keeps at most one open draft per requirement, however often it runs", async () => {
    const rt = createDemoRuntime({ env: {} });
    await runChasing(rt.ctx, DEMO_NOW, empty());
    const before = openDrafts(rt.ctx).length;
    expect(await runChasing(rt.ctx, DEMO_NOW, empty())).toEqual([]);
    expect(openDrafts(rt.ctx)).toHaveLength(before);
  });

  it("uses the model's wording when its answer passes the number check", async () => {
    const rt = createDemoRuntime({ env: {} });
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple");
    const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, MAPLE_HOA);
    if (!file || !req) throw new Error("seed missing");
    const context = buildChaseContext(rt.ctx, file, req, 2, DEMO_NOW, rt.users.processor);
    if (!context) throw new Error("no contact");
    const transport = new RecordedTransport();
    transport.record(
      buildDraftRequest(context),
      JSON.stringify({
        subject: "Second request: HOA letter for 123 Maple St",
        body: "Hello, please send it.",
      }),
    );
    const made = await runChasing(rt.ctx, DEMO_NOW, transport, { fileId: "file-123-maple" });
    expect(made.find((m) => m.requirementId === MAPLE_HOA)?.source).toBe("model");
    const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, made[0]?.draftId ?? "");
    expect(draft?.subject).toBe("Second request: HOA letter for 123 Maple St");
  });

  it("waits out the cooldown, then escalates once, then stops", async () => {
    const rt = createDemoRuntime({ env: {} });
    const [pat, cleo] = [rt.actAs("processor"), rt.actAs("closer")];
    const send = async (id: string) =>
      approveAndMarkSent(rt.ctx, id, { requester: pat, approver: cleo, sender: cleo }, rt.outbox);
    const second = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-123-maple" });
    await send(second.find((m) => m.requirementId === MAPLE_HOA)?.draftId ?? "");
    // Sent today: too soon for another.
    expect(
      await runChasing(rt.ctx, "2026-12-18T09:00:00.000Z", empty(), { fileId: "file-123-maple" }),
    ).toEqual([]);
    const third = await runChasing(rt.ctx, "2026-12-20T09:00:00.000Z", empty(), {
      fileId: "file-123-maple",
    });
    const escalation = third.find((m) => m.requirementId === MAPLE_HOA);
    expect(escalation).toMatchObject({ level: 3 });
    const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, escalation?.draftId ?? "");
    expect(draft?.to).toContain("Max Manager");
    await send(escalation?.draftId ?? "");
    expect(
      await runChasing(rt.ctx, "2026-12-30T09:00:00.000Z", empty(), { fileId: "file-123-maple" }),
    ).toEqual([]);
  });

  it("makes first requests for requirements that are not due yet only when asked to", async () => {
    const rt = createDemoRuntime({ env: {} });
    const none = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-9-cedar" });
    expect(none).toEqual([]);
    const initial = await runChasing(rt.ctx, DEMO_NOW, empty(), {
      fileId: "file-9-cedar",
      initialRequests: true,
    });
    expect(initial.length).toBeGreaterThan(0);
    expect(initial.every((m) => m.level === 1)).toBe(true);
  });

  it("skips closed files, requirements it has no contact for, and a tenant with no processor", async () => {
    const rt = createDemoRuntime({ env: {} });
    const closed = rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple");
    if (closed) rt.ctx.store.files.put(rt.ctx.tenantId, { ...closed, stage: "post-closing" });
    delete rt.ctx.ledger.contacts["file-48-oak"]?.payoffLender;
    const made = await runChasing(rt.ctx, DEMO_NOW, empty());
    expect(made.some((m) => m.fileId === "file-123-maple")).toBe(false);
    const noPro = createDemoRuntime({ env: {} });
    noPro.ctx.ledger.contacts = {};
    expect(await runChasing(noPro.ctx, DEMO_NOW, empty())).toEqual([]);
    const lonely = createDemoRuntime({ env: {} });
    const users = lonely.ctx.store.users
      .list(lonely.ctx.tenantId)
      .filter((u) => u.role !== "processor");
    lonely.ctx.store.users = {
      ...lonely.ctx.store.users,
      list: () => users,
    };
    expect(await runChasing(lonely.ctx, DEMO_NOW, empty())).toEqual([]);
  });

  it("does not chase for a document that is already on the file", async () => {
    const rt = createDemoRuntime({ env: {} });
    const made = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-123-maple" });
    expect(made.some((m) => m.requirementId.endsWith("wire-instructions"))).toBe(false);
  });
});

describe("approveAndMarkSent", () => {
  async function oneDraft() {
    const rt = createDemoRuntime({ env: {} });
    const made = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-123-maple" });
    return { rt, id: made[0]?.draftId ?? "" };
  }

  it("goes request, approve, link, mark sent, then to the outbox", async () => {
    const { rt, id } = await oneDraft();
    const people = {
      requester: rt.actAs("processor"),
      approver: rt.actAs("closer"),
      sender: rt.actAs("closer"),
    };
    const sent = await approveAndMarkSent(rt.ctx, id, people, rt.outbox);
    expect(sent.ok && sent.value).toMatchObject({ status: "sent" });
    expect(rt.outbox.sent).toHaveLength(1);
    expect(rt.outbox.sent[0]).toMatchObject({ draftId: id, fileId: "file-123-maple" });
    const again = await approveAndMarkSent(rt.ctx, id, people, rt.outbox);
    expect(again.ok).toBe(false);
    expect(rt.outbox.sent).toHaveLength(1);
  });

  it("refuses at each step and sends nothing", async () => {
    const { rt, id } = await oneDraft();
    const [pat, cleo] = [rt.actAs("processor"), rt.actAs("closer")];
    const client = rt.users.client;
    const attempts = [
      { requester: client, approver: cleo, sender: cleo },
      { requester: pat, approver: client, sender: cleo },
      { requester: pat, approver: cleo, sender: client },
    ];
    for (const people of attempts) {
      expect((await approveAndMarkSent(rt.ctx, id, people, rt.outbox)).ok).toBe(false);
    }
    const missing = await approveAndMarkSent(
      rt.ctx,
      "no-draft",
      { requester: pat, approver: cleo, sender: cleo },
      rt.outbox,
    );
    expect(missing.ok).toBe(false);
    expect(rt.outbox.sent).toHaveLength(0);
  });
});

describe("approveDraftOnly", () => {
  async function oneDraft() {
    const rt = createDemoRuntime({ env: {} });
    const made = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-123-maple" });
    return { rt, id: made[0]?.draftId ?? "" };
  }

  it("approves and links the draft but does not send it", async () => {
    const { rt, id } = await oneDraft();
    const approved = approveDraftOnly(rt.ctx, id, {
      requester: rt.actAs("processor"),
      approver: rt.actAs("closer"),
    });
    expect(approved.ok && approved.value).toMatchObject({ status: "approved" });
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.sentAt).toBeUndefined();
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("refuses the writer, a client, and a draft that is gone", async () => {
    const { rt, id } = await oneDraft();
    const [pat, cleo] = [rt.actAs("processor"), rt.actAs("closer")];
    expect(approveDraftOnly(rt.ctx, id, { requester: pat, approver: pat }).ok).toBe(false);
    expect(approveDraftOnly(rt.ctx, id, { requester: rt.users.client, approver: cleo }).ok).toBe(
      false,
    );
    expect(approveDraftOnly(rt.ctx, id, { requester: pat, approver: rt.users.client }).ok).toBe(
      false,
    );
    expect(approveDraftOnly(rt.ctx, "no-draft", { requester: pat, approver: cleo }).ok).toBe(false);
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.status).toBe("draft");
  });
});

describe("a refused approval leaves nothing behind", () => {
  async function oneDraft() {
    const rt = createDemoRuntime({ env: {} });
    const made = await runChasing(rt.ctx, DEMO_NOW, empty(), { fileId: "file-123-maple" });
    return { rt, id: made[0]?.draftId ?? "" };
  }
  const state = (rt: Awaited<ReturnType<typeof oneDraft>>["rt"], id: string) => ({
    audit: rt.ctx.audit.list(rt.ctx.tenantId),
    approvals: rt.ctx.store.approvals.list(rt.ctx.tenantId),
    draft: rt.ctx.store.drafts.get(rt.ctx.tenantId, id),
    sent: rt.outbox.sent.length,
  });

  it("the writer approving their own draft: no pending request, no audit entry", async () => {
    const { rt, id } = await oneDraft();
    const pat = rt.actAs("processor");
    const before = state(rt, id);
    const refused = approveDraftOnly(rt.ctx, id, { requester: pat, approver: pat });
    expect(refused).toEqual({ ok: false, reason: "You cannot approve your own request" });
    expect(state(rt, id)).toEqual(before);
    const sent = await approveAndMarkSent(
      rt.ctx,
      id,
      { requester: pat, approver: pat, sender: pat },
      rt.outbox,
    );
    expect(sent).toEqual({ ok: false, reason: "You cannot approve your own request" });
    expect(state(rt, id)).toEqual(before);
  });

  it("a draft that is gone or already approved: nothing is requested for it", async () => {
    const { rt, id } = await oneDraft();
    const [pat, cleo] = [rt.actAs("processor"), rt.actAs("closer")];
    const people = { requester: pat, approver: cleo };
    const missing = state(rt, "no-draft");
    expect(approveDraftOnly(rt.ctx, "no-draft", people)).toEqual({
      ok: false,
      reason: "Draft not found",
    });
    expect(state(rt, "no-draft")).toEqual(missing);
    expect(approveDraftOnly(rt.ctx, id, people).ok).toBe(true);
    const done = state(rt, id);
    expect(approveDraftOnly(rt.ctx, id, people)).toEqual({
      ok: false,
      reason: "Draft is already approved",
    });
    expect(state(rt, id)).toEqual(done);
  });

  it("every mix of people: a refusal changes nothing, an approval leaves exactly its own trail", async () => {
    const roles = ["processor", "closer", "manager", "client"] as const;
    for (const requesterRole of roles) {
      for (const approverRole of roles) {
        for (const senderRole of roles) {
          const { rt, id } = await oneDraft();
          const people = {
            requester: requesterRole === "client" ? rt.users.client : rt.actAs(requesterRole),
            approver: approverRole === "client" ? rt.users.client : rt.actAs(approverRole),
            sender: senderRole === "client" ? rt.users.client : rt.actAs(senderRole),
          };
          const before = state(rt, id);
          const result = await approveAndMarkSent(rt.ctx, id, people, rt.outbox);
          const where = `${requesterRole} asks, ${approverRole} approves, ${senderRole} sends`;
          if (result.ok) {
            expect(state(rt, id).draft?.status, where).toBe("sent");
            expect(state(rt, id).audit.length - before.audit.length, where).toBe(4);
          } else {
            expect(state(rt, id), where).toEqual(before);
          }
        }
      }
    }
  });
});

describe("runChasing when nobody is saved to write to", () => {
  it("tells the caller which requirements it could not draft for, and drafts nothing for them", async () => {
    const rt = createDemoRuntime({ env: {} });
    rt.ctx.ledger.contacts = {};
    const skipped: string[] = [];
    const made = await runChasing(rt.ctx, DEMO_NOW, empty(), {
      onNoContact: (requirement) => skipped.push(requirement.id),
    });
    expect(made).toEqual([]);
    expect(skipped).toContain(MAPLE_HOA);
    expect(openDrafts(rt.ctx)).toEqual([]);
  });
});

describe("OutboxSender", () => {
  it("keeps a copy of what it was given and returns a receipt", async () => {
    const outbox = new OutboxSender({ now: () => "2026-12-17T09:00:00.000Z", newId: () => "x" });
    const receipt = await outbox.send({
      draftId: "d",
      fileId: "f",
      to: "a",
      subject: "s",
      body: "b",
    });
    expect(receipt).toEqual({ messageId: "outbox-1", at: "2026-12-17T09:00:00.000Z" });
    expect(outbox.sent).toHaveLength(1);
  });
});
