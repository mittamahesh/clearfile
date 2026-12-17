import {
  buildChecklist,
  can,
  ok,
  type Requirement,
  type Result,
  refuse,
  transitionFile,
  type User,
} from "@clearfile/core";
import type { Attachment } from "./adapters";
import { syncQueue } from "./queue-sync";
import { refreshRequirement } from "./requirements";
import type { WorkflowContext } from "./state";

/**
 * The checklist builds itself: requirements for the file type and practice model, any document
 * already read is checked against them, and the file moves from intake to requirements.
 */
export function startFile(
  ctx: WorkflowContext,
  actor: User,
  fileId: string,
): Result<Requirement[]> {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  if (ctx.store.requirements.list(ctx.tenantId).some((r) => r.fileId === fileId)) {
    return refuse("The checklist is already built");
  }
  const requirements = buildChecklist(file);
  for (const req of requirements) ctx.store.requirements.put(ctx.tenantId, req);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "checklist.built",
    subject: { type: "file", id: fileId },
    before: null,
    after: `${requirements.length} requirements`,
  });
  const moved = transitionFile(ctx, actor, fileId, "requirements", {
    requirements,
    settlementSignedOff: false,
    openConflicts: 0,
    fundsReleased: false,
  });
  if (!moved.ok) return refuse(moved.reason);
  for (const doc of ctx.store.documents.list(ctx.tenantId).filter((d) => d.fileId === fileId)) {
    refreshRequirement(ctx, doc.id);
  }
  syncQueue(ctx);
  return ok(ctx.store.requirements.list(ctx.tenantId).filter((r) => r.fileId === fileId));
}

/** A person adds a document to a file (a scan, a download). Reading it is a separate step. */
export function uploadDocument(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  attachment: Attachment,
): Result<string> {
  if (!can(user, "document:upload", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot upload documents`);
  }
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return refuse("File not found");
  if (ctx.store.documents.get(ctx.tenantId, attachment.id) !== undefined) {
    return refuse("That document is already on the file");
  }
  ctx.store.documents.put(ctx.tenantId, { ...attachment, tenantId: ctx.tenantId, fileId });
  ctx.ledger.docMeta[attachment.id] = { receivedAt: ctx.deps.now(), emailId: null };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "document.uploaded",
    subject: { type: "document", id: attachment.id },
    before: null,
    after: `${attachment.kind} added to ${fileId}`,
  });
  return ok(attachment.id);
}
