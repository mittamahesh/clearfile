import { RecordedTransport } from "@clearfile/ai";
import { ANYONE } from "@clearfile/mail";
import {
  createDemoRuntime,
  DEMO_NOW,
  mailRecordFor,
  openDrafts,
  runChasing,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { describeEvent } from "./activity";
import { followUpsFor } from "./file-extras";
import { approveAndPlanSend, planRetrySend, recordSendOutcome } from "./mail-commands";

const ROUTE = { from: "Office <orders@example.test>", policy: ANYONE };

async function office() {
  const rt = createDemoRuntime({ env: {} });
  const made = await runChasing(rt.ctx, DEMO_NOW, new RecordedTransport(), {
    fileId: "file-123-maple",
  });
  return { rt, id: made[0]?.draftId ?? "", closer: rt.actAs("closer") };
}

describe("the two halves of sending", () => {
  it("plans a send for an approved draft, with who it is for", async () => {
    const { rt, id, closer } = await office();
    const plan = approveAndPlanSend(rt, closer, id, ROUTE);
    if (!("send" in plan)) throw new Error("expected a send");
    expect(plan.send.who).toBe("Maple Court HOA Manager");
    expect(plan.send.message.to).toContain("@");
  });

  it("names a recipient with no display name by their address", async () => {
    const { rt, id, closer } = await office();
    const draft = rt.ctx.store.drafts.get(rt.ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    rt.ctx.store.drafts.put(rt.ctx.tenantId, { ...draft, to: "<ari@agent.example.test>" });
    const plan = approveAndPlanSend(rt, closer, id, ROUTE);
    expect(plan).toMatchObject({ send: { who: "<ari@agent.example.test>" } });
  });

  it("passes on the reason when someone else may not approve, without blaming the writer", async () => {
    const { rt, id } = await office();
    const plan = approveAndPlanSend(rt, rt.users.client, id, ROUTE);
    expect(plan).toEqual({
      done: { ok: false, message: "A client cannot approve a draft" },
    });
    expect(rt.ctx.ledger.mail).toEqual({});
  });

  it("says what each answer meant, with or without 'Approved' in front", async () => {
    const { rt, id, closer } = await office();
    approveAndPlanSend(rt, closer, id, ROUTE);
    const said = (result: Parameters<typeof recordSendOutcome>[3], approvedNow: boolean) => {
      const record = mailRecordFor(rt.ctx, id);
      if (record) rt.ctx.ledger.mail[id] = { ...record, state: "sending" };
      return recordSendOutcome(rt, closer, id, result, "Ari", approvedNow);
    };
    expect(said({ status: "rejected", reason: "No." }, true)).toEqual({
      ok: false,
      message: "Approved. Not sent. No.",
    });
    expect(said({ status: "refused", reason: "Test mode." }, false)).toEqual({
      ok: false,
      message: "Not sent. Test mode.",
    });
    expect(said({ status: "unknown", reason: "Slow." }, false).message).toBe(
      "Unknown whether it was sent. Slow. Check the mail provider. It will not be sent again on its own.",
    );
    expect(said({ status: "accepted", messageId: "m" }, false)).toEqual({
      ok: true,
      message: "Sent to Ari.",
    });
  });

  it("an answer for something that was never started is refused and changes nothing", async () => {
    const { rt, id, closer } = await office();
    const result = recordSendOutcome(
      rt,
      closer,
      id,
      { status: "accepted", messageId: "m" },
      "Ari",
      true,
    );
    expect(result).toEqual({ ok: false, message: "This message is not waiting to be sent." });
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, id)?.status).toBe("draft");
  });

  it("a retry on a draft nobody approved is refused and plans nothing", async () => {
    const { rt, id, closer } = await office();
    expect(planRetrySend(rt, closer, id, ROUTE)).toEqual({
      done: { ok: false, message: "Not sent. It has not been approved yet." },
    });
  });
});

describe("how a follow-up is shown", () => {
  it("shows nothing about mail for a draft that never had a mail record", async () => {
    const { rt, id } = await office();
    expect(followUpsFor(rt.ctx, "file-123-maple").find((r) => r.id === id)?.mail).toBeNull();
  });

  it("shows when it was sent, in the viewer's time, only after the provider accepted", async () => {
    const { rt, id, closer } = await office();
    const plan = approveAndPlanSend(rt, closer, id, ROUTE);
    expect(plan).toHaveProperty("send");
    const during = followUpsFor(rt.ctx, "file-123-maple").find((r) => r.id === id);
    expect(during?.mail).toMatchObject({ state: "sending", sentAt: null, retryable: false });
    recordSendOutcome(rt, closer, id, { status: "accepted", messageId: "m" }, "Ari", true);
    const row = followUpsFor(rt.ctx, "file-123-maple").find((r) => r.id === id);
    expect(row?.status).toBe("sent");
    expect(row?.mail?.state).toBe("sent");
    expect(row?.mail?.sentAt).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (am|pm)$/);
    expect(row?.mail?.retryable).toBe(false);
  });

  it("a failed or refused send can be tried again; an unknown one cannot", async () => {
    const { rt, id, closer } = await office();
    approveAndPlanSend(rt, closer, id, ROUTE);
    const row = () => followUpsFor(rt.ctx, "file-123-maple").find((r) => r.id === id)?.mail;
    recordSendOutcome(rt, closer, id, { status: "rejected", reason: "Busy." }, "Ari", true);
    expect(row()).toMatchObject({ state: "failed", reason: "Busy.", retryable: true });
    planRetrySend(rt, closer, id, ROUTE);
    recordSendOutcome(rt, closer, id, { status: "unknown", reason: "Slow." }, "Ari", false);
    expect(row()).toMatchObject({ state: "unknown", retryable: false });
  });

  it("tells the story of a send in plain sentences", async () => {
    const { rt, id, closer } = await office();
    approveAndPlanSend(rt, closer, id, ROUTE);
    recordSendOutcome(rt, closer, id, { status: "accepted", messageId: "m" }, "Ari", true);
    const text = rt.ctx.store.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.subject.id === id)
      .map((e) => describeEvent(rt.ctx, e));
    expect(text).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Asked the mail provider to send a follow-up/),
        expect.stringMatching(/^Marked a message as sent, after the mail provider took it\.$/),
        expect.stringMatching(/^Sent a follow-up by email \(sent to Maple Court HOA Manager/),
      ]),
    );
    for (const action of ["mail.failed", "mail.refused"] as const) {
      const event = {
        ...(rt.ctx.store.audit.list(rt.ctx.tenantId)[0] as object),
        action,
        after: "because",
        subject: { type: "draft", id },
      };
      expect(describeEvent(rt.ctx, event as never)).toMatch(
        action === "mail.failed"
          ? /^A follow-up was not sent: because/
          : /^A follow-up was held back: because/,
      );
    }
    expect(openDrafts(rt.ctx).some((d) => d.id === id)).toBe(false);
  });
});
