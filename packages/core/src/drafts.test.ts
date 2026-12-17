import { describe, expect, it } from "vitest";
import { recordApproval, requestApproval } from "./approvals";
import { approveDraft, createDraft, markDraftSent } from "./drafts";
import { makeContext, makeFile, makeUser, TENANT_A } from "./testing";

const pat = makeUser();
const cleo = makeUser({ id: "user-cleo", role: "closer" });
const input = {
  fileId: "file-maple",
  to: "hoa@example.com",
  subject: "HOA letter",
  body: "Please send the HOA letter.",
};

function setup() {
  const ctx = makeContext();
  ctx.store.files.put(TENANT_A, makeFile());
  return ctx;
}

function approvedDraft(ctx: ReturnType<typeof setup>) {
  const draft = createDraft(ctx, pat, input);
  if (!draft.ok) throw new Error(draft.reason);
  const req = requestApproval(ctx, pat, { type: "draft", id: draft.value.id }, 1);
  if (!req.ok) throw new Error(req.reason);
  recordApproval(ctx, cleo, req.value.id);
  return { draft: draft.value, approvalId: req.value.id };
}

describe("drafts", () => {
  it("starts as a draft and logs it", () => {
    const ctx = setup();
    const result = createDraft(ctx, pat, input);
    expect(result).toMatchObject({ ok: true, value: { status: "draft", createdBy: "user-pat" } });
    expect(ctx.audit.list(TENANT_A)[0]?.action).toBe("draft.created");
  });

  it("refuses a client, or a file that is not there", () => {
    const ctx = setup();
    const client = makeUser({ role: "client", fileId: "file-maple" });
    expect(createDraft(ctx, client, input)).toMatchObject({ ok: false });
    expect(createDraft(ctx, pat, { ...input, fileId: "nope" })).toEqual({
      ok: false,
      reason: "File not found",
    });
  });

  it("cannot be sent without an approval", () => {
    const ctx = setup();
    const draft = createDraft(ctx, pat, input);
    if (!draft.ok) throw new Error();
    expect(markDraftSent(ctx, pat, draft.value.id)).toEqual({
      ok: false,
      reason: "A draft needs an approval before it can be sent",
    });
    expect(ctx.store.drafts.get(TENANT_A, draft.value.id)?.status).toBe("draft");
  });

  it("is approved only by a completed approval for that same draft", () => {
    const ctx = setup();
    const draft = createDraft(ctx, pat, input);
    if (!draft.ok) throw new Error();
    const pending = requestApproval(ctx, pat, { type: "draft", id: draft.value.id }, 1);
    if (!pending.ok) throw new Error();
    expect(approveDraft(ctx, pat, draft.value.id, pending.value.id)).toMatchObject({ ok: false });
    expect(approveDraft(ctx, pat, draft.value.id, "missing")).toMatchObject({ ok: false });
    recordApproval(ctx, cleo, pending.value.id);
    const other = requestApproval(ctx, pat, { type: "draft", id: "another-draft" }, 1);
    if (!other.ok) throw new Error();
    recordApproval(ctx, cleo, other.value.id);
    expect(approveDraft(ctx, pat, draft.value.id, other.value.id)).toMatchObject({ ok: false });
    const wrongType = requestApproval(ctx, pat, { type: "waiver", id: draft.value.id }, 1);
    if (!wrongType.ok) throw new Error();
    recordApproval(ctx, cleo, wrongType.value.id);
    expect(approveDraft(ctx, pat, draft.value.id, wrongType.value.id)).toMatchObject({ ok: false });
    expect(approveDraft(ctx, pat, "missing", pending.value.id)).toEqual({
      ok: false,
      reason: "Draft not found",
    });
  });

  it("goes draft, approved, sent, and cannot go twice", () => {
    const ctx = setup();
    const { draft, approvalId } = approvedDraft(ctx);
    const approved = approveDraft(ctx, pat, draft.id, approvalId);
    expect(approved).toMatchObject({ ok: true, value: { status: "approved", approvalId } });
    expect(approveDraft(ctx, pat, draft.id, approvalId)).toEqual({
      ok: false,
      reason: "Draft is already approved",
    });
    const sent = markDraftSent(ctx, pat, draft.id);
    expect(sent).toMatchObject({ ok: true, value: { status: "sent" } });
    expect(sent.ok && sent.value.sentAt).toBeTruthy();
    expect(markDraftSent(ctx, pat, draft.id)).toMatchObject({ ok: false });
    expect(ctx.audit.list(TENANT_A).map((e) => e.action)).toContain("draft.sent");
    expect(ctx.audit.verify(TENANT_A)).toEqual({ ok: true });
  });

  it("will not send when the stored approval is not complete, a client tries, or the draft is missing", () => {
    const ctx = setup();
    const { draft, approvalId } = approvedDraft(ctx);
    approveDraft(ctx, pat, draft.id, approvalId);
    const approval = ctx.store.approvals.get(TENANT_A, approvalId);
    if (!approval) throw new Error();
    ctx.store.approvals.put(TENANT_A, { ...approval, status: "pending" });
    expect(markDraftSent(ctx, pat, draft.id)).toMatchObject({ ok: false });
    const client = makeUser({ role: "client", fileId: "file-maple" });
    expect(markDraftSent(ctx, client, draft.id)).toMatchObject({ ok: false });
    expect(markDraftSent(ctx, pat, "nope")).toEqual({ ok: false, reason: "Draft not found" });
  });
});
