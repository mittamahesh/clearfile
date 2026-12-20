import { FIELDS_BY_KIND } from "@clearfile/ai";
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
import { stateNotice } from "./file-state";
import { hasClosingDate } from "./new-file";
import { syncQueue } from "./queue-sync";
import { refreshRequirement } from "./requirements";
import type { WorkflowContext } from "./state";

/** The contract fields a file cannot start without. The rest still show on the review screen. */
export function isRequiredContractField(key: string): boolean {
  return FIELDS_BY_KIND["purchase-contract"].find((d) => d.key === key)?.optional !== true;
}

/**
 * Labels of the required contract fields on a file that no one has settled yet (unknown or
 * needs-human). An optional one (earnest money, contract date) never holds the file back.
 */
export function unsettledContractFields(ctx: WorkflowContext, fileId: string): string[] {
  const labels = new Map(FIELDS_BY_KIND["purchase-contract"].map((d) => [d.key, d.label]));
  return Object.values(ctx.ledger.readings)
    .filter((r) => r.fileId === fileId && r.aiKind === "purchase-contract")
    .flatMap((r) => Object.entries(r.fields))
    .filter(([key, f]) => f.value.status !== "accepted" && isRequiredContractField(key))
    .map(([key]) => labels.get(key) ?? key);
}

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
  const unsettled = unsettledContractFields(ctx, fileId);
  if (unsettled.length > 0) {
    return refuse(`Settle these contract fields first: ${unsettled.join(", ")}`);
  }
  const stateProblem = stateNotice(file);
  if (stateProblem !== null) return refuse(`Confirm the state first. ${stateProblem}`);
  if (!hasClosingDate(file)) return refuse("Add the closing date first.");
  const missing = (["buyer", "seller"] as const).filter(
    (role) => !file.parties.some((p) => p.role === role),
  );
  if (missing.length > 0) return refuse(`Add the ${missing.join(" and ")} name first`);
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
