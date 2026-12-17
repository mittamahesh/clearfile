import type { Requirement } from "@clearfile/core";
import { type ReviewFlag, SYSTEM_ACTOR, type WorkflowContext } from "./state";

export const flagQueueId = (flag: ReviewFlag): string => `queue:${flag.id}`;

/** Review flags on a document that nobody has closed yet. */
export function openFlagsFor(ctx: WorkflowContext, documentId: string): ReviewFlag[] {
  return Object.values(ctx.ledger.flags).filter(
    (f) => f.documentId === documentId && ctx.ledger.resolvedQueue[flagQueueId(f)] === undefined,
  );
}

/**
 * A document satisfies its requirement only when every field was accepted (by all three reads
 * or by a person) and no review flag is still open. A wire-instructions requirement is the one
 * exception: it means "verified by phone", so only the money workflow can satisfy it.
 */
export function refreshRequirement(ctx: WorkflowContext, documentId: string): Requirement | null {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  const reading = ctx.ledger.readings[documentId];
  if (doc === undefined || reading === undefined || doc.kind === "wire-instructions") return null;
  const req = ctx.store.requirements
    .list(ctx.tenantId)
    .find((r) => r.fileId === doc.fileId && r.documentKind === doc.kind && r.status === "open");
  const clear =
    Object.values(reading.fields).every((f) => f.value.status === "accepted") &&
    openFlagsFor(ctx, documentId).length === 0;
  if (req === undefined || !clear) return null;
  const next: Requirement = { ...req, status: "satisfied", satisfiedByDocumentId: doc.id };
  ctx.store.requirements.put(ctx.tenantId, next);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "requirement.satisfied",
    subject: { type: "requirement", id: req.id },
    before: req.status,
    after: `satisfied by ${doc.id}`,
  });
  return next;
}
