import type { Context } from "./context";
import { can } from "./permissions";
import { ok, type Result, refuse } from "./result";
import type { DraftMessage, User } from "./schemas";

export interface DraftInput {
  fileId: string;
  to: string;
  subject: string;
  body: string;
}

/** Every outside message starts as a draft. Nothing here sends anything. */
export function createDraft(ctx: Context, author: User, input: DraftInput): Result<DraftMessage> {
  const { tenantId } = author;
  if (!can(author, "draft:create", { tenantId, fileId: input.fileId })) {
    return refuse(`A ${author.role} cannot draft messages`);
  }
  if (ctx.store.files.get(tenantId, input.fileId) === undefined) return refuse("File not found");
  const draft: DraftMessage = {
    id: ctx.deps.newId(),
    tenantId,
    ...input,
    createdBy: author.id,
    status: "draft",
  };
  ctx.store.drafts.put(tenantId, draft);
  ctx.audit.record({
    tenantId,
    actorId: author.id,
    action: "draft.created",
    subject: { type: "draft", id: draft.id },
    before: null,
    after: `draft to ${draft.to}`,
  });
  return ok(draft);
}

/** Links a draft to a completed approval for that draft. */
export function approveDraft(
  ctx: Context,
  actor: User,
  draftId: string,
  approvalId: string,
): Result<DraftMessage> {
  const { tenantId } = actor;
  const draft = ctx.store.drafts.get(tenantId, draftId);
  const approval = ctx.store.approvals.get(tenantId, approvalId);
  if (draft === undefined) return refuse("Draft not found");
  if (draft.status !== "draft") return refuse(`Draft is already ${draft.status}`);
  if (
    approval === undefined ||
    approval.status !== "approved" ||
    approval.subject.type !== "draft" ||
    approval.subject.id !== draft.id
  ) {
    return refuse("There is no completed approval for this draft");
  }
  const next: DraftMessage = { ...draft, status: "approved", approvalId: approval.id };
  ctx.store.drafts.put(tenantId, next);
  ctx.audit.record({
    tenantId,
    actorId: actor.id,
    action: "draft.approved",
    subject: { type: "draft", id: draft.id },
    before: draft.status,
    after: next.status,
  });
  return ok(next);
}

/**
 * Marks an approved draft as sent. The real send happens elsewhere, after this succeeds.
 * A draft that was not approved can never become sent.
 */
export function markDraftSent(ctx: Context, actor: User, draftId: string): Result<DraftMessage> {
  const { tenantId } = actor;
  if (!can(actor, "draft:send", { tenantId })) return refuse(`A ${actor.role} cannot send`);
  const draft = ctx.store.drafts.get(tenantId, draftId);
  if (draft === undefined) return refuse("Draft not found");
  const approval =
    draft.approvalId === undefined
      ? undefined
      : ctx.store.approvals.get(tenantId, draft.approvalId);
  if (draft.status !== "approved" || approval?.status !== "approved") {
    return refuse("A draft needs an approval before it can be sent");
  }
  const next: DraftMessage = { ...draft, status: "sent", sentAt: ctx.deps.now() };
  ctx.store.drafts.put(tenantId, next);
  ctx.audit.record({
    tenantId,
    actorId: actor.id,
    action: "draft.sent",
    subject: { type: "draft", id: draft.id },
    before: draft.status,
    after: next.status,
  });
  return ok(next);
}
