import type { DraftMessage } from "@clearfile/core";
import type { WorkflowContext } from "@clearfile/workflows";
import { wallTime } from "./basics";
import { approverFor, buildQueueItems } from "./queue-model";
import { actorName } from "./team";
import type { QueueItem } from "./types";

export type FollowUpRow = {
  id: string;
  to: string;
  subject: string;
  body: string;
  status: "draft" | "approved" | "sent";
  writtenBy: string;
  /** Who is able to approve it (someone other than its writer), for the hint under the button. */
  approver: string | null;
  sentOn: string | null;
};

function toRow(ctx: WorkflowContext, draft: DraftMessage): FollowUpRow {
  return {
    id: draft.id,
    to: draft.to,
    subject: draft.subject,
    body: draft.body,
    status: draft.status === "sent" || draft.status === "approved" ? draft.status : "draft",
    writtenBy: actorName(ctx, draft.createdBy),
    approver: approverFor(ctx, draft)?.name ?? null,
    sentOn: draft.sentAt === undefined ? null : wallTime(draft.sentAt).slice(0, 10),
  };
}

/** Drafts waiting for approval first, then the ones already sent, newest first. */
export function followUpsFor(ctx: WorkflowContext, fileId: string): FollowUpRow[] {
  return ctx.store.drafts
    .list(ctx.tenantId)
    .filter((draft) => draft.fileId === fileId)
    .map((draft) => toRow(ctx, draft))
    .sort(
      (a, b) =>
        Number(b.status === "draft") - Number(a.status === "draft") ||
        (b.sentOn ?? "").localeCompare(a.sentOn ?? ""),
    );
}

export type OpenItem = QueueItem & {
  /** A person can close this with a note. Items the code closes itself, or that have their own screen, cannot. */
  closable: boolean;
};

/** What is waiting on a person for one file. */
export function openItemsFor(ctx: WorkflowContext, fileId: string): OpenItem[] {
  return buildQueueItems(ctx)
    .filter((item) => item.fileId === fileId && item.reason !== "approve")
    .map((item) => ({
      ...item,
      closable:
        item.id.startsWith("queue:") &&
        !item.id.startsWith("queue:flag:") &&
        !item.id.startsWith("queue:conflict:"),
    }));
}

/**
 * The document the review shows: the one asked for, else the one with the most still waiting on
 * a person, else the most recently read. Null when nothing on the file has been read.
 */
export function reviewDocumentId(
  ctx: WorkflowContext,
  fileId: string,
  requested?: string | null,
): string | null {
  const readings = Object.values(ctx.ledger.readings).filter((r) => r.fileId === fileId);
  if (requested && readings.some((r) => r.documentId === requested)) return requested;
  const waiting = (documentId: string): number =>
    Object.values(ctx.ledger.readings[documentId]?.fields ?? {}).filter(
      (f) => f.value.status !== "accepted",
    ).length +
    Object.values(ctx.ledger.flags).filter(
      (flag) =>
        flag.documentId === documentId &&
        ctx.ledger.resolvedQueue[`queue:${flag.id}`] === undefined,
    ).length;
  const ranked = [...readings].sort(
    (a, b) => waiting(b.documentId) - waiting(a.documentId) || b.readAt.localeCompare(a.readAt),
  );
  return ranked[0]?.documentId ?? null;
}
