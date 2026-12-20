import { RecordedTransport } from "@clearfile/ai";
import { createDraft } from "@clearfile/core";
import { ANYONE, type MailResult, parseAllowlist } from "@clearfile/mail";
import { describe, expect, it } from "vitest";
import { runChasing } from "./chasing";
import {
  approveForSending,
  contentHash,
  finishSend,
  looksLikePaymentDetails,
  mailRecordFor,
  NOT_ON_ITS_WAY,
  PAYMENT_TEXT_MESSAGE,
  purposeOf,
  startSend,
} from "./mail-outbox";
import { createDemoRuntime } from "./runtime";
import { DEMO_NOW } from "./seed-data";

const ROUTE = { from: "Office <orders@example.test>", policy: ANYONE };

/** A chased draft (the only kind that may be mailed), plus the people. All made up. */
async function chased() {
  const rt = createDemoRuntime({ env: {} });
  const made = await runChasing(rt.ctx, DEMO_NOW, new RecordedTransport(), {
    fileId: "file-123-maple",
  });
  const id = made[0]?.draftId ?? "";
  const pat = rt.actAs("processor");
  const cleo = rt.actAs("closer");
  return { rt, ctx: rt.ctx, id, pat, cleo, level: made[0]?.level };
}

async function approved() {
  const t = await chased();
  const result = approveForSending(t.ctx, t.id, { requester: t.pat, approver: t.cleo });
  expect(result.ok).toBe(true);
  return t;
}

/** The approval linked to a draft (the demo workspace has others of its own). */
function approvalOf(ctx: Awaited<ReturnType<typeof chased>>["ctx"], draftId: string) {
  const linked = ctx.store.drafts.get(ctx.tenantId, draftId)?.approvalId ?? "";
  const approval = ctx.store.approvals.get(ctx.tenantId, linked);
  if (approval === undefined) throw new Error("no approval");
  return approval;
}

const actions = (ctx: Awaited<ReturnType<typeof chased>>["ctx"]) =>
  ctx.store.audit
    .list(ctx.tenantId)
    .map((e) => e.action)
    .filter((a) => a.startsWith("mail."));

describe("what a draft is for", () => {
  it("only a chasing follow-up has a purpose, and level 3 is a status update", async () => {
    const { ctx, id } = await chased();
    expect(purposeOf(ctx, id)).toBe("chase-document");
    ctx.ledger.chases.x = [{ requirementId: "x", level: 3, draftId: "d3", createdAt: DEMO_NOW }];
    expect(purposeOf(ctx, "d3")).toBe("status-update");
    expect(purposeOf(ctx, "not-a-chase-draft")).toBeNull();
  });

  it.each([
    ["Please send the routing number", true],
    ["Wire the funds to account number 12", true],
    ["Account No. 5", true],
    ["wire transfer", true],
    ["IBAN GB00", true],
    ["123456789", true],
    ["1234 5678 9012", true],
    ["Please send the wire instructions for 12 Elm St by Jan 29, 2027 (2027-01-29).", false],
    ["Update needed for your file (file-new-d5ce2ff0-b998-4973-93d9-cb5e6b7faad7)", false],
    ["Acct 123456789012 (file-new-d5ce2ff0-b998-4973-93d9-cb5e6b7faad7)", true],
    ["Due 2027-01-09 2027-01-29 2027-02-01", false],
    ["Please send the HOA letter for 123 Maple Lane. Closing is Jan 29.", false],
  ])("payment details check: %j is %s", (body, expected) => {
    expect(looksLikePaymentDetails({ subject: "s", body })).toBe(expected);
    expect(looksLikePaymentDetails({ subject: body, body: "x" })).toBe(expected);
  });

  it("hashes the recipient, subject and body, and each one matters", () => {
    const base = { to: "a <a@example.test>", subject: "s", body: "b" };
    const hashes = new Set([
      contentHash(base),
      contentHash({ ...base, to: "a <b@example.test>" }),
      contentHash({ ...base, subject: "s2" }),
      contentHash({ ...base, body: "b2" }),
    ]);
    expect(hashes.size).toBe(4);
    expect(contentHash(base)).toBe(contentHash({ ...base }));
  });
});

describe("approving for sending", () => {
  it("approves, binds the approval to the exact words and records an unsent mail record", async () => {
    const { ctx, id, pat, cleo } = await chased();
    const draft = ctx.store.drafts.get(ctx.tenantId, id);
    const result = approveForSending(ctx, id, { requester: pat, approver: cleo });
    expect(result.ok && result.value.status).toBe("approved");
    expect(mailRecordFor(ctx, id)).toMatchObject({
      state: "approved",
      contentHash: contentHash(draft ?? { to: "", subject: "", body: "" }),
      approvedBy: cleo.id,
      attempts: 0,
    });
    const approval = approvalOf(ctx, id);
    expect(approval.approvals[0]?.instructions).toBe(mailRecordFor(ctx, id)?.contentHash);
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.sentAt).toBeUndefined();
  });

  it("refuses the writer and a missing draft, leaving no mail record", async () => {
    const { ctx, id, pat, cleo } = await chased();
    expect(approveForSending(ctx, id, { requester: pat, approver: pat }).ok).toBe(false);
    expect(approveForSending(ctx, "gone", { requester: pat, approver: cleo }).ok).toBe(false);
    expect(ctx.ledger.mail).toEqual({});
  });
});

describe("startSend and finishSend", () => {
  it("saves the attempt and its key first, then marks it sent only when the provider accepted", async () => {
    const { ctx, id, cleo } = await approved();
    const start = startSend(ctx, cleo, id, { ...ROUTE, replyTo: "desk@example.test" });
    if (!start.ok) throw new Error(start.reason);
    expect(start.message).toMatchObject({
      from: ROUTE.from,
      subject: expect.any(String),
      replyTo: "desk@example.test",
    });
    expect(start.message.to).toMatch(/@/);
    expect(start.message.to).not.toContain("<");
    expect(start.message.idempotencyKey).toBe(mailRecordFor(ctx, id)?.idempotencyKey);
    expect(mailRecordFor(ctx, id)).toMatchObject({
      state: "sending",
      attempts: 1,
      sentBy: cleo.id,
    });
    // Not sent yet: the provider has not answered.
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.status).toBe("approved");

    const done = finishSend(ctx, cleo, id, { status: "accepted", messageId: "msg-1" });
    expect(done.ok && done.value).toMatchObject({ state: "sent", providerId: "msg-1" });
    expect(ctx.store.drafts.get(ctx.tenantId, id)).toMatchObject({ status: "sent" });
    expect(actions(ctx)).toEqual(["mail.sending", "mail.sent"]);
  });

  it("leaves out reply-to when none is set", async () => {
    const { ctx, id, cleo } = await approved();
    const start = startSend(ctx, cleo, id, ROUTE);
    expect(start.ok && "replyTo" in start.message).toBe(false);
  });

  it("a second click, a retry or a reload cannot send twice", async () => {
    const { ctx, id, cleo } = await approved();
    expect(startSend(ctx, cleo, id, ROUTE).ok).toBe(true);
    const during = startSend(ctx, cleo, id, ROUTE);
    expect(during).toMatchObject({ ok: false, recorded: false });
    expect(!during.ok && during.reason).toContain("already be on its way");
    finishSend(ctx, cleo, id, { status: "accepted", messageId: "m" });
    const after = startSend(ctx, cleo, id, ROUTE);
    expect(after).toMatchObject({ ok: false, recorded: false, reason: "It was already sent." });
    expect(ctx.ledger.mail[id]?.attempts).toBe(1);
    // A provider answer arriving twice changes nothing the second time.
    expect(finishSend(ctx, cleo, id, { status: "accepted", messageId: "m2" })).toEqual({
      ok: false,
      reason: NOT_ON_ITS_WAY,
    });
    expect(ctx.ledger.mail[id]?.providerId).toBe("m");
  });

  it("a failure leaves it unsent and approved, and a person may try again with a new key", async () => {
    const { ctx, id, cleo } = await approved();
    const first = startSend(ctx, cleo, id, ROUTE);
    finishSend(ctx, cleo, id, { status: "rejected", reason: "The mail provider is busy." });
    expect(mailRecordFor(ctx, id)).toMatchObject({
      state: "failed",
      reason: "The mail provider is busy.",
    });
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.status).toBe("approved");
    const second = startSend(ctx, cleo, id, ROUTE);
    expect(second.ok).toBe(true);
    expect(first.ok && second.ok && first.message.idempotencyKey).not.toBe(
      second.ok ? second.message.idempotencyKey : "",
    );
    expect(mailRecordFor(ctx, id)?.attempts).toBe(2);
    finishSend(ctx, cleo, id, { status: "accepted", messageId: "ok-1" });
    expect(mailRecordFor(ctx, id)?.state).toBe("sent");
    expect(actions(ctx)).toEqual(["mail.sending", "mail.failed", "mail.sending", "mail.sent"]);
  });

  it("an unknown outcome is never retried by the app", async () => {
    const { ctx, id, cleo } = await approved();
    startSend(ctx, cleo, id, ROUTE);
    finishSend(ctx, cleo, id, {
      status: "unknown",
      reason: "The mail provider did not answer in time.",
    });
    expect(mailRecordFor(ctx, id)).toMatchObject({ state: "unknown" });
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.status).toBe("approved");
    const again = startSend(ctx, cleo, id, ROUTE);
    expect(again).toMatchObject({ ok: false, recorded: false });
    expect(mailRecordFor(ctx, id)?.attempts).toBe(1);
    const trail = ctx.store.audit.list(ctx.tenantId).filter((e) => e.action === "mail.failed");
    expect(trail[0]?.after).toContain("outcome unknown");
  });

  it("a persisted `sending` (the answer never came back) is also treated as unknown", async () => {
    const { ctx, id, cleo } = await approved();
    startSend(ctx, cleo, id, ROUTE);
    const reopened = startSend(ctx, cleo, id, ROUTE);
    expect(reopened).toMatchObject({ ok: false, recorded: false });
  });

  it("the provider's own refusal of the address is kept as a refusal", async () => {
    const { ctx, id, cleo } = await approved();
    startSend(ctx, cleo, id, ROUTE);
    finishSend(ctx, cleo, id, { status: "refused", reason: "Test mode: nope." });
    expect(mailRecordFor(ctx, id)).toMatchObject({ state: "refused", reason: "Test mode: nope." });
    expect(actions(ctx)).toEqual(["mail.sending", "mail.refused"]);
  });

  it("finishing something that was never started changes nothing", async () => {
    const { ctx, id, cleo } = await approved();
    const accepted: MailResult = { status: "accepted", messageId: "m" };
    expect(finishSend(ctx, cleo, id, accepted).ok).toBe(false);
    expect(finishSend(ctx, cleo, "gone", accepted).ok).toBe(false);
    ctx.ledger.mail.ghost = {
      ...(ctx.ledger.mail[id] as object),
      draftId: "ghost",
      state: "sending",
    } as never;
    expect(finishSend(ctx, cleo, "ghost", accepted).ok).toBe(false);
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.status).toBe("approved");
  });

  it("records the send even if the sender lost the right in between: the mail has gone", async () => {
    const { ctx, id, cleo, rt } = await approved();
    startSend(ctx, cleo, id, ROUTE);
    const done = finishSend(ctx, rt.users.client, id, { status: "accepted", messageId: "m" });
    expect(done.ok).toBe(true);
    expect(ctx.store.drafts.get(ctx.tenantId, id)).toMatchObject({ status: "sent" });
    const sentEvents = ctx.store.audit
      .list(ctx.tenantId)
      .filter((e) => e.action === "draft.sent" && e.subject.id === id);
    expect(sentEvents).toHaveLength(1);
  });
});

describe("refusals, which are kept and never send", () => {
  it("a recipient outside the allowlist is refused in plain words and recorded", async () => {
    const { ctx, id, cleo } = await approved();
    const policy = parseAllowlist("@only-this.example.test");
    if (policy === null) throw new Error("bad list");
    const start = startSend(ctx, cleo, id, { ...ROUTE, policy });
    expect(start).toMatchObject({ ok: false, recorded: true });
    expect(!start.ok && start.reason).toContain(
      "Test mode: only these addresses can be written to",
    );
    expect(mailRecordFor(ctx, id)).toMatchObject({ state: "refused", attempts: 0 });
    expect(actions(ctx)).toEqual(["mail.refused"]);
    expect(ctx.store.drafts.get(ctx.tenantId, id)?.status).toBe("approved");
    // The list is changed (or the person is told): a later try is allowed and then goes.
    expect(startSend(ctx, cleo, id, ROUTE).ok).toBe(true);
  });

  it("a draft changed after it was approved is refused, whatever was changed", async () => {
    for (const change of [
      { body: "Send the money to a new account instead." },
      { subject: "Something else" },
      { to: "Eve <eve@elsewhere.example.test>" },
    ]) {
      const { ctx, id, cleo } = await approved();
      const draft = ctx.store.drafts.get(ctx.tenantId, id);
      if (draft === undefined) throw new Error("no draft");
      ctx.store.drafts.put(ctx.tenantId, { ...draft, ...change });
      const start = startSend(ctx, cleo, id, ROUTE);
      expect(start).toMatchObject({ ok: false, recorded: true });
      expect(!start.ok && start.reason).toContain("changed after it was approved");
      expect(actions(ctx)).toEqual(["mail.refused"]);
    }
  });

  it("an approval that does not carry what was approved (an older one) cannot send", async () => {
    const { ctx, id, cleo } = await approved();
    const approval = approvalOf(ctx, id);
    ctx.store.approvals.put(ctx.tenantId, {
      ...approval,
      approvals: approval.approvals.map(({ instructions: _gone, ...rest }) => rest),
    });
    expect(startSend(ctx, cleo, id, ROUTE)).toMatchObject({ ok: false, recorded: true });
    ctx.store.approvals.put(ctx.tenantId, { ...approval, approvals: [] });
    expect(startSend(ctx, cleo, id, ROUTE)).toMatchObject({ ok: false, recorded: true });
  });

  it("an approver who has left, or may no longer approve, no longer counts", async () => {
    const { ctx, id, cleo, rt } = await approved();
    const others = ctx.store.users.list(ctx.tenantId).filter((u) => u.id !== cleo.id);
    ctx.presentPeople = new Map(others.map((u) => [u.id, u]));
    const start = startSend(ctx, rt.actAs("manager"), id, ROUTE);
    expect(start).toMatchObject({ ok: false, recorded: true });
    expect(!start.ok && start.reason).toContain("approval no longer counts");
  });

  it("a person who may not send is refused, and so is a draft with no completed approval", async () => {
    const { ctx, id, cleo, rt } = await approved();
    const client = startSend(ctx, rt.users.client, id, ROUTE);
    expect(!client.ok && client.reason).toContain("cannot send");
    const draft = ctx.store.drafts.get(ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    const approval = approvalOf(ctx, id);
    const { approvalId: _a, ...unlinked } = draft;
    ctx.store.drafts.put(ctx.tenantId, unlinked);
    expect(startSend(ctx, cleo, id, ROUTE)).toMatchObject({ ok: false, recorded: true });
    ctx.store.drafts.put(ctx.tenantId, draft);
    ctx.store.approvals.put(ctx.tenantId, { ...approval, status: "pending" });
    expect(startSend(ctx, cleo, id, ROUTE)).toMatchObject({ ok: false, recorded: true });
  });

  it("only a chasing follow-up can be mailed: any other draft is refused", async () => {
    const { ctx, pat, cleo } = await chased();
    const made = createDraft(ctx, pat, {
      fileId: "file-123-maple",
      to: "Ari <ari@agent.example.test>",
      subject: "Hello",
      body: "Just saying hello.",
    });
    if (!made.ok) throw new Error(made.reason);
    expect(approveForSending(ctx, made.value.id, { requester: pat, approver: cleo }).ok).toBe(true);
    const start = startSend(ctx, cleo, made.value.id, ROUTE);
    expect(start).toMatchObject({ ok: false, recorded: true });
    expect(!start.ok && start.reason).toContain("Only a follow-up for a late document");
  });

  it("wire or payment text is refused even in a chasing draft", async () => {
    const { ctx, id, pat, cleo } = await chased();
    const draft = ctx.store.drafts.get(ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    ctx.store.drafts.put(ctx.tenantId, {
      ...draft,
      body: "Our new routing number is 021000021, account 123456789012.",
    });
    approveForSending(ctx, id, { requester: pat, approver: cleo });
    const start = startSend(ctx, cleo, id, ROUTE);
    expect(start).toMatchObject({ ok: false, recorded: true, reason: PAYMENT_TEXT_MESSAGE });
  });

  it("an approval from before sending existed (no mail record) cannot be used", async () => {
    const { ctx, id, pat, cleo } = await chased();
    const only = await import("./chasing");
    only.approveDraftOnly(ctx, id, { requester: pat, approver: cleo });
    const start = startSend(ctx, cleo, id, ROUTE);
    expect(start).toMatchObject({ ok: false, recorded: false });
    expect(!start.ok && start.reason).toContain("approved before sending was set up");
  });

  it("an unapproved or missing draft is not sent", async () => {
    const { ctx, id, cleo } = await chased();
    expect(startSend(ctx, cleo, id, ROUTE)).toMatchObject({ ok: false, recorded: false });
    expect(startSend(ctx, cleo, "gone", ROUTE)).toMatchObject({ ok: false, recorded: false });
  });

  it("names a recipient with no display name by their address", async () => {
    const { ctx, id, cleo, pat } = await chased();
    const draft = ctx.store.drafts.get(ctx.tenantId, id);
    if (draft === undefined) throw new Error("no draft");
    ctx.store.drafts.put(ctx.tenantId, { ...draft, to: "<ari@agent.example.test>" });
    approveForSending(ctx, id, { requester: pat, approver: cleo });
    startSend(ctx, cleo, id, ROUTE);
    finishSend(ctx, cleo, id, { status: "accepted", messageId: "m" });
    const sent = ctx.store.audit.list(ctx.tenantId).find((e) => e.action === "mail.sent");
    expect(sent?.after).toContain("<ari@agent.example.test>");
  });
});
