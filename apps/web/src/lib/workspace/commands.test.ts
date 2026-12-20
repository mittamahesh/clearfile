import { verifyChain } from "@clearfile/core";
import {
  createDemoRuntime,
  createLiveRuntime,
  createLiveWorkspace,
  openDrafts,
  openQueue,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import {
  approveFollowUp,
  closeQueueItem,
  DEMO_ONLY_MESSAGE,
  inboundChoices,
  markFlagReviewed,
  readDocumentNow,
  readSampleContract,
  resolveFieldValue,
  runChasingNow,
  simulateInbound,
  startFileNow,
  verifyAudit,
} from "./commands";
import { buildFileDetail } from "./file-model";
import { intakeModel } from "./intake-model";
import { buildReviewModel } from "./review-model";

const fresh = () => playMorning(createDemoRuntime({ env: {} }));

describe("approveFollowUp", () => {
  it("sends once a second person approves, and puts both people on the audit trail", async () => {
    const rt = await fresh();
    const draft = openDrafts(rt.ctx)[0];
    expect(draft?.status).toBe("draft");
    const result = await approveFollowUp(rt, rt.actAs("closer"), draft?.id ?? "");
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/^Approved and sent to Maple Court HOA Manager/);
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, draft?.id ?? "")?.status).toBe("sent");
    expect(rt.outbox.sent).toHaveLength(1);
    const actors = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "approval.recorded" || e.action === "draft.sent")
      .map((e) => e.actorId);
    expect(actors).toContain("user-cleo");
  });

  it("refuses the person who wrote the draft, and explains who has to approve it", async () => {
    const rt = await fresh();
    const draft = openDrafts(rt.ctx)[0];
    const result = await approveFollowUp(rt, rt.actAs("processor"), draft?.id ?? "");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/cannot approve your own request/);
    expect(result.message).toMatch(/Pat Processor wrote this draft/);
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("says so when the draft is already gone", async () => {
    const rt = await fresh();
    const result = await approveFollowUp(rt, rt.actAs("closer"), "no-such-draft");
    expect(result).toEqual({
      ok: false,
      message: "That follow-up is no longer waiting for approval.",
    });
  });
});

describe("runChasingNow", () => {
  it("drafts follow-ups for the person acting, and sends nothing", async () => {
    const rt = await fresh();
    const before = openDrafts(rt.ctx).length;
    const result = await runChasingNow(rt, rt.actAs("processor"));
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/^Drafted \d+ follow-ups?\. Nothing is sent/);
    expect(openDrafts(rt.ctx).length).toBeGreaterThan(before);
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("reports when there is nothing left to chase for a file", async () => {
    const rt = await fresh();
    const result = await runChasingNow(rt, rt.actAs("processor"), "file-310-birch");
    expect(result).toEqual({
      ok: true,
      message: "Nothing to chase right now. Every late item already has a follow-up.",
    });
  });
});

describe("contract intake", () => {
  it("reads the sample contract once and leaves the unclear date for a person", async () => {
    const rt = await fresh();
    const pat = rt.actAs("processor");
    expect((await readSampleContract(rt, pat)).ok).toBe(true);
    const again = await readSampleContract(rt, pat);
    expect(again.ok).toBe(true);
    const model = buildReviewModel(rt.ctx, "doc-contract-birch");
    const closing = model?.fields.find((f) => f.key === "closing_date");
    expect(closing?.status).toBe("unknown");
    expect(closing?.display).toBe("Unknown");
    expect(closing?.suggestions.map((s) => s.value)).toEqual(["2027-01-08", "2027-01-11"]);
  });

  it("needs a note, and a real value, before a person's choice is saved", async () => {
    const rt = await fresh();
    const pat = rt.actAs("processor");
    await readSampleContract(rt, pat);
    const base = { documentId: "doc-contract-birch", field: "closing_date" };
    expect(await resolveFieldValue(rt, pat, { ...base, value: "2027-01-08", note: "  " })).toEqual({
      ok: false,
      message: "Add a short note on why you chose this value.",
    });
    const bad = await resolveFieldValue(rt, pat, { ...base, value: "soon", note: "I think so" });
    expect(bad.ok).toBe(false);
    const good = await resolveFieldValue(rt, pat, {
      ...base,
      value: "2027-01-08",
      note: "Matches the signature page",
    });
    expect(good.ok).toBe(true);
    const closing = buildReviewModel(rt.ctx, "doc-contract-birch")?.fields.find(
      (f) => f.key === "closing_date",
    );
    expect(closing).toMatchObject({
      display: "Jan 8, 2027",
      chip: { label: "Entered by a person" },
      resolved: { by: "Pat Processor", note: "Matches the signature page" },
    });
    const logged = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .find((e) => e.action === "document.field-resolved");
    expect(logged?.actorId).toBe("user-pat");
  });

  it("builds the checklist when the file starts, once the screen shows nothing left to choose", async () => {
    const rt = await fresh();
    const pat = rt.actAs("processor");
    await readSampleContract(rt, pat);
    expect(intakeModel(rt.ctx, "file-310-birch")?.unresolved).toEqual(["Closing date"]);
    await resolveFieldValue(rt, pat, {
      documentId: "doc-contract-birch",
      field: "closing_date",
      value: "2027-01-08",
      note: "Matches the signature page",
    });
    expect(intakeModel(rt.ctx, "file-310-birch")?.unresolved).toEqual([]);
    const started = startFileNow(rt, pat, "file-310-birch");
    expect(started).toMatchObject({ ok: true });
    expect(started.message).toMatch(/checklist has \d+ requirements/);
    expect(buildFileDetail(rt.ctx, "file-310-birch")?.requirements.length).toBeGreaterThan(0);
    expect(startFileNow(rt, pat, "file-310-birch").ok).toBe(false);
  });

  it("makes the closing date a person chooses the file's closing date, so the checklist follows it", async () => {
    const rt = await fresh();
    const pat = rt.actAs("processor");
    await readSampleContract(rt, pat);
    await resolveFieldValue(rt, pat, {
      documentId: "doc-contract-birch",
      field: "closing_date",
      value: "2027-01-15",
      note: "The second date is the closing",
    });
    expect(intakeModel(rt.ctx, "file-310-birch")?.file.closesOn).toBe("2027-01-15");
    startFileNow(rt, pat, "file-310-birch");
    const commitment = rt.ctx.store.requirements.get(rt.ctx.tenantId, "file-310-birch:commitment");
    expect(commitment?.dueAt).toBe("2026-12-25");
  });
});

describe("readDocumentNow", () => {
  it("reads a document three times when a staff member asks", async () => {
    const rt = await fresh();
    const result = await readDocumentNow(rt, rt.actAs("processor"), "doc-wire-maple-original");
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/^Read three times\. \d+ of \d+ values accepted/);
  });

  it("refuses a client link and a document that is not on a file", async () => {
    const rt = await fresh();
    expect((await readDocumentNow(rt, rt.actAs("closer"), "nope")).message).toBe(
      "That document is not on a file.",
    );
    const client = {
      id: "user-client-x",
      tenantId: rt.ctx.tenantId,
      name: "Client",
      role: "client" as const,
      fileId: "file-123-maple",
    };
    const refused = await readDocumentNow(rt, client, "doc-wire-maple-original");
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/client cannot ask for a document to be read/);
  });
});

describe("queue items", () => {
  it("closes an item with the person's note on the audit trail", async () => {
    const rt = await fresh();
    const item = openQueue(rt.ctx).find((i) => i.id.startsWith("queue:inbox:email-unrelated"));
    const result = closeQueueItem(rt, rt.actAs("closer"), item?.id ?? "", "A vendor, not ours.");
    expect(result.ok).toBe(true);
    expect(openQueue(rt.ctx).some((i) => i.id === item?.id)).toBe(false);
  });

  it("refuses to close without a note", async () => {
    const rt = await fresh();
    const item = openQueue(rt.ctx)[0];
    expect(closeQueueItem(rt, rt.actAs("closer"), item?.id ?? "", "").ok).toBe(false);
  });

  it("marks a payoff flag as checked, with a note", async () => {
    const rt = await fresh();
    const flag = "queue:flag:doc-payoff-maple:payoff-variance";
    expect(markFlagReviewed(rt, rt.actAs("closer"), flag, "").ok).toBe(false);
    const done = markFlagReviewed(rt, rt.actAs("closer"), flag, "Called Harbor, amount confirmed.");
    expect(done.ok).toBe(true);
    const row = buildReviewModel(rt.ctx, "doc-payoff-maple")?.flags.find(
      (f) => f.queueItemId === flag,
    );
    expect(row).toMatchObject({ open: false, resolved: { by: "Cleo Closer" } });
  });
});

describe("simulateInbound", () => {
  it("lists every fixture email and which ones already arrived", async () => {
    const rt = await fresh();
    const choices = inboundChoices(rt);
    expect(choices.length).toBeGreaterThanOrEqual(10);
    expect(choices.find((c) => c.id === "email-maple-payoff")?.arrived).toBe(true);
    expect(choices.find((c) => c.id === "email-birch-contract")?.arrived).toBe(false);
  });

  it("sorts a wire-change email, holds it, and never sends anything", async () => {
    const rt = await fresh();
    const result = await simulateInbound(rt, rt.actAs("processor"), "email-maple-wire-change");
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/was held for a person/);
    expect(result.message).toMatch(/Nothing was sent\.$/);
    expect(rt.outbox.sent).toHaveLength(0);
    expect(rt.ctx.ledger.inbox["email-maple-wire-change"]?.outcome).toBe("held");
  });

  it("attaches a contract to its file and reads it", async () => {
    const rt = await fresh();
    const result = await simulateInbound(rt, rt.actAs("processor"), "email-birch-contract");
    expect(result.message).toMatch(/matched to a file\. 1 document read/);
  });

  it("refuses repeats, unknown emails and client links", async () => {
    const rt = await fresh();
    const pat = rt.actAs("processor");
    expect((await simulateInbound(rt, pat, "email-maple-payoff")).message).toBe(
      "That email already arrived.",
    );
    expect((await simulateInbound(rt, pat, "email-nope")).message).toBe(
      "That email is not in the demo set.",
    );
    const client = { ...pat, id: "c", role: "client" as const };
    expect((await simulateInbound(rt, client, "email-oak-hoa")).ok).toBe(false);
  });
});

describe("verifyAudit", () => {
  it("says the chain is intact for a closer, and counts the events", async () => {
    const rt = await fresh();
    const result = verifyAudit(rt, rt.actAs("closer"));
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/^The audit chain is intact\. All \d+ events/);
  });

  it("refuses a processor, who cannot read the audit trail", async () => {
    const rt = await fresh();
    const result = verifyAudit(rt, rt.actAs("processor"));
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/processor cannot check the audit trail/);
  });

  it("says plainly where the chain is broken when an event was edited", async () => {
    const rt = await fresh();
    const events = rt.ctx.audit.list(rt.ctx.tenantId);
    const tampered = events.map((e, i) => (i === 3 ? { ...e, after: "edited" } : e));
    expect(verifyChain(tampered).ok).toBe(false);
    const spy = { ...rt, ctx: { ...rt.ctx, audit: { ...rt.ctx.audit, list: () => tampered } } };
    const result = verifyAudit(spy as typeof rt, rt.actAs("manager"));
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/^The audit chain is broken at event \d+:/);
  });
});

describe("approving a follow-up in a live workspace", () => {
  /** The morning's draft, in a workspace that says it is live: nothing can be mailed from it. */
  const live = async () => ({ ...(await fresh()), workspace: "live" as const });

  it("records the approval but never marks the draft sent, and says so", async () => {
    const rt = await live();
    const draft = openDrafts(rt.ctx)[0];
    const result = await approveFollowUp(rt, rt.actAs("closer"), draft?.id ?? "");
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(
      /^Approved\. It was not sent\. Sending is not set up: approval records your decision only\./,
    );
    expect(result.message).not.toMatch(/demo|outbox|sent to/i);
    const kept = rt.ctx.store.drafts.get(rt.ctx.tenantId, draft?.id ?? "");
    expect(kept).toMatchObject({ status: "approved" });
    expect(kept?.sentAt).toBeUndefined();
    expect(rt.outbox.sent).toHaveLength(0);
    // It cannot be approved a second time, and is no longer waiting.
    const again = await approveFollowUp(rt, rt.actAs("manager"), draft?.id ?? "");
    expect(again).toEqual({
      ok: false,
      message: "That follow-up is no longer waiting for approval.",
    });
  });

  it("says a wrong mail setup is wrong, and still sends nothing", async () => {
    const rt = await live();
    const draft = openDrafts(rt.ctx)[0];
    const result = await approveFollowUp(
      rt,
      rt.actAs("closer"),
      draft?.id ?? "",
      "Mail is set up wrongly.",
    );
    expect(result.message).toMatch(/^Approved\. It was not sent\. Mail is set up wrongly\./);
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, draft?.id ?? "")?.sentAt).toBeUndefined();
  });

  it("refuses the person who wrote the draft without pointing at a switcher that is not there", async () => {
    const rt = await live();
    const draft = openDrafts(rt.ctx)[0];
    const result = await approveFollowUp(rt, rt.actAs("processor"), draft?.id ?? "");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(
      /Pat Processor wrote this draft, so someone else has to approve it\.$/,
    );
    expect(result.message).not.toMatch(/acting as/);
    expect(rt.ctx.store.drafts.get(rt.ctx.tenantId, draft?.id ?? "")?.status).toBe("draft");
  });

  it("passes on any other refusal as it is", async () => {
    const rt = await live();
    const draft = openDrafts(rt.ctx)[0];
    const result = await approveFollowUp(rt, rt.users.client, draft?.id ?? "");
    expect(result.ok).toBe(false);
    expect(result.message).not.toMatch(/wrote this draft/);
  });
});

describe("running the chasing engine", () => {
  it("says there is nobody to write to when late items have no contact saved", async () => {
    const rt = createDemoRuntime({ env: {} });
    rt.ctx.ledger.contacts = {};
    const result = await runChasingNow(rt, rt.actAs("processor"));
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(
      /^Nothing was drafted\. No contact is saved for who holds \d+ items? that needs? chasing, so there is nobody to write to yet\.$/,
    );
    expect(openDrafts(rt.ctx)).toEqual([]);
  });

  it("drafts what it can and says what it could not", async () => {
    const rt = createDemoRuntime({ env: {} });
    delete rt.ctx.ledger.contacts["file-123-maple"]?.hoa;
    const result = await runChasingNow(rt, rt.actAs("processor"));
    expect(result.message).toMatch(
      /^Drafted \d+ follow-ups?\. Nothing is sent until someone else approves\. No contact is saved for who holds 1 item that needs chasing/,
    );
  });

  it("keeps the old words when everything late already has a follow-up", async () => {
    const rt = await fresh();
    await runChasingNow(rt, rt.actAs("processor"));
    expect(await runChasingNow(rt, rt.actAs("processor"))).toEqual({
      ok: true,
      message: "Nothing to chase right now. Every late item already has a follow-up.",
    });
  });
});

describe("the demo tools in a live workspace", () => {
  const live = () =>
    createLiveRuntime(
      createLiveWorkspace({
        officeName: "Example Office",
        people: [{ email: "cleo@example.test", name: "Cleo Example", role: "closer" }],
      }),
    );

  it("refuse to put the sample contract or the sample mail into a real office", async () => {
    const rt = live();
    const cleo = rt.actAs("closer");
    expect(await readSampleContract(rt, cleo)).toEqual({ ok: false, message: DEMO_ONLY_MESSAGE });
    expect(await simulateInbound(rt, cleo, "email-maple-payoff")).toEqual({
      ok: false,
      message: DEMO_ONLY_MESSAGE,
    });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toEqual([]);
    expect(rt.ctx.store.documents.list(rt.ctx.tenantId)).toEqual([]);
    expect(rt.ctx.ledger.inbox).toEqual({});
    expect(rt.ctx.store.audit.list(rt.ctx.tenantId)).toEqual([]);
  });
});
