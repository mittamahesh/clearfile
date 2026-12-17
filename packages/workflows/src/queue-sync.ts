import {
  buildQueue,
  type Conflict,
  dateOf,
  detectConflicts,
  type NamedExtraction,
  type QueueItem,
  type Role,
  rankQueue,
  type Severity,
  type User,
} from "@clearfile/core";
import { findUser, SYSTEM_ACTOR, type WorkflowContext } from "./state";

/** Every value read from the documents on a file, named by document kind and field. */
export function namedExtractions(ctx: WorkflowContext, fileId: string): NamedExtraction[] {
  const out: NamedExtraction[] = [];
  for (const reading of Object.values(ctx.ledger.readings)) {
    if (reading.fileId !== fileId) continue;
    for (const [field, item] of Object.entries(reading.fields)) {
      out.push({
        tenantId: ctx.tenantId,
        fileId,
        field: `${reading.aiKind}.${field}`,
        documentId: reading.documentId,
        value: item.value,
      });
    }
  }
  return out;
}

export function conflictsFor(ctx: WorkflowContext, fileId: string): Conflict[] {
  return detectConflicts(namedExtractions(ctx, fileId));
}

export interface RaiseInput {
  id: string;
  fileId: string;
  reason: string;
  severity: Severity;
  owner: Role;
  dueAt?: string | null;
  source: QueueItem["source"];
}

/** Puts an item in the queue and assigns it to the first person with the owning role. */
export function raiseItem(ctx: WorkflowContext, input: RaiseInput): QueueItem {
  const known = ctx.store.queueItems.get(ctx.tenantId, input.id) !== undefined;
  const item: QueueItem = {
    id: input.id,
    tenantId: ctx.tenantId,
    fileId: input.fileId,
    reason: input.reason,
    severity: input.severity,
    owner: input.owner,
    dueAt: input.dueAt ?? null,
    source: input.source,
  };
  ctx.store.queueItems.put(ctx.tenantId, item);
  if (known) return item;
  const assignee = findUser(ctx, input.owner);
  if (assignee !== undefined) ctx.ledger.assignments[item.id] = assignee.id;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: "queue.raised",
    subject: { type: "queue-item", id: item.id },
    before: null,
    after: `${item.severity} for ${assignee?.name ?? item.owner}: ${item.reason}`,
  });
  return item;
}

export function resolveItem(ctx: WorkflowContext, itemId: string, by: string, note: string): void {
  if (ctx.ledger.resolvedQueue[itemId] !== undefined) return;
  ctx.ledger.resolvedQueue[itemId] = { by, at: ctx.deps.now(), note };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: by,
    action: "queue.resolved",
    subject: { type: "queue-item", id: itemId },
    before: "open",
    after: note,
  });
}

/** A person closes an item. Refuses a client link, and an item that does not exist. */
export function resolveQueueItem(
  ctx: WorkflowContext,
  user: User,
  itemId: string,
  note: string,
): { ok: true } | { ok: false; reason: string } {
  if (user.role === "client") return { ok: false, reason: "A client link cannot close items" };
  if (ctx.store.queueItems.get(ctx.tenantId, itemId) === undefined) {
    return { ok: false, reason: "Queue item not found" };
  }
  if (note.trim() === "") return { ok: false, reason: "Closing an item needs a short note" };
  resolveItem(ctx, itemId, user.id, note.trim());
  return { ok: true };
}

/** Items the code derives itself (not the ones raised by the inbox, the reader or chasing). */
const isDerived = (item: QueueItem): boolean =>
  item.source.type === "requirement" || item.id.startsWith("queue:conflict:");

/**
 * Rebuilds the derived part of the queue with core's `buildQueue`: every unresolved requirement
 * and every conflict. Derived items whose cause went away are closed by the system.
 */
export function syncQueue(ctx: WorkflowContext): QueueItem[] {
  const wanted = new Set<string>();
  const now = ctx.deps.now();
  for (const file of ctx.store.files.list(ctx.tenantId)) {
    const requirements = ctx.store.requirements
      .list(ctx.tenantId)
      .filter((r) => r.fileId === file.id);
    for (const item of buildQueue(file, requirements, conflictsFor(ctx, file.id), now)) {
      wanted.add(item.id);
      if (ctx.ledger.resolvedQueue[item.id] === undefined) raiseItem(ctx, item);
    }
  }
  for (const item of ctx.store.queueItems.list(ctx.tenantId)) {
    if (isDerived(item) && !wanted.has(item.id)) {
      resolveItem(ctx, item.id, SYSTEM_ACTOR, "No longer needed");
    }
  }
  return openQueue(ctx);
}

export interface QueueEntry extends QueueItem {
  assigneeId: string | null;
}

/** Everything still open, most severe first. */
export function openQueue(ctx: WorkflowContext): QueueEntry[] {
  const open = ctx.store.queueItems
    .list(ctx.tenantId)
    .filter((item) => ctx.ledger.resolvedQueue[item.id] === undefined);
  return rankQueue(open).map((item) => ({
    ...item,
    assigneeId: ctx.ledger.assignments[item.id] ?? null,
  }));
}

export function today(ctx: WorkflowContext, nowIso?: string): string {
  return dateOf(nowIso ?? ctx.deps.now());
}
