import { FIELDS_BY_KIND } from "@clearfile/ai";
import { can, type DraftMessage, isUnknownClosing, type User } from "@clearfile/core";
import {
  buildSettlement,
  openDrafts,
  openQueue,
  type QueueEntry,
  UNFILED,
  type WorkflowContext,
} from "@clearfile/workflows";
import { prettyDates } from "../format";
import { todayLocal } from "./basics";
import { documentTitle } from "./documents";
import { staff } from "./team";
import type { QueueItem, QueueReason } from "./types";

const INBOX = "queue:inbox:";
const CONFLICT = "queue:conflict:";
const CHANGED = "queue:instructions-changed:";
const UNREADABLE = "queue:unreadable:";

/** The words on the button, by what the item is. */
const ACTIONS: Record<QueueReason, string> = {
  held: "Review",
  mismatch: "Review",
  "over-limit": "Review",
  approve: "Approve",
  choose: "Choose",
  unreadable: "Open the file",
  unmatched: "Review",
  "new-file": "Confirm",
  overdue: "Follow up",
};

function reasonOf(ctx: WorkflowContext, entry: QueueEntry): QueueReason {
  if (entry.id.startsWith(INBOX)) {
    return ctx.ledger.inbox[entry.id.slice(INBOX.length)]?.classification.hold === true
      ? "held"
      : "unmatched";
  }
  if (entry.id.startsWith(CHANGED)) return "held";
  if (entry.id.startsWith("queue:flag:")) return "mismatch";
  if (entry.id.startsWith(UNREADABLE)) return "unreadable";
  return entry.id.startsWith(CONFLICT) ? "choose" : "overdue";
}

/** "purchase-contract.closing_date" in the plain words a person would say. */
function conflictField(ctx: WorkflowContext, entry: QueueEntry) {
  const name = entry.id.slice(`${CONFLICT}${entry.fileId}:`.length);
  const [kind = "", key = ""] = name.split(".");
  const reading = Object.values(ctx.ledger.readings).find(
    (r) => r.fileId === entry.fileId && r.aiKind === kind,
  );
  const label = FIELDS_BY_KIND[kind as keyof typeof FIELDS_BY_KIND]?.find((d) => d.key === key);
  const doc = reading ? ctx.store.documents.get(ctx.tenantId, reading.documentId) : undefined;
  return {
    reading,
    label: label?.label ?? key,
    docName: doc ? documentTitle(ctx, doc) : "document",
  };
}

function summaryOf(ctx: WorkflowContext, entry: QueueEntry, reason: QueueReason): string {
  if (reason !== "choose") return prettyDates(entry.reason);
  const { label, docName } = conflictField(ctx, entry);
  return `${label} on the ${docName.toLowerCase()} needs your choice. The three reads did not settle it, so nothing was guessed.`;
}

function hrefOf(ctx: WorkflowContext, entry: QueueEntry, reason: QueueReason): string {
  if (entry.id.startsWith(INBOX)) {
    const email = entry.id.slice(INBOX.length);
    return reason === "held" && entry.fileId !== UNFILED ? "/money" : `/inbox?email=${email}`;
  }
  if (reason === "held") return "/money";
  if (reason === "unreadable") return `/files/${entry.fileId}#docs`;
  const flag = ctx.ledger.flags[entry.id.slice("queue:".length)];
  if (flag !== undefined) return `/files/${entry.fileId}?doc=${flag.documentId}#review`;
  if (reason === "choose") {
    const { reading } = conflictField(ctx, entry);
    return `/files/${entry.fileId}${reading ? `?doc=${reading.documentId}` : ""}#review`;
  }
  return `/files/${entry.fileId}`;
}

function fromEntry(ctx: WorkflowContext, entry: QueueEntry): QueueItem {
  const reason = reasonOf(ctx, entry);
  const owner = ctx.store.users.get(ctx.tenantId, entry.assigneeId ?? "");
  return {
    id: entry.id,
    fileId: entry.fileId,
    reason,
    summary: summaryOf(ctx, entry, reason),
    dueAt: entry.dueAt,
    ownerId: owner?.id ?? entry.owner,
    ownerName: owner?.name ?? "Unassigned",
    ownerRole: entry.owner,
    href: hrefOf(ctx, entry, reason),
    actionLabel: ACTIONS[reason],
  };
}

/** The person who can approve a draft: someone with the right who did not write it. */
export function approverFor(ctx: WorkflowContext, draft: DraftMessage): User | undefined {
  return staff(ctx).find(
    (user) =>
      user.id !== draft.createdBy &&
      can(user, "draft:approve", { tenantId: ctx.tenantId, fileId: draft.fileId }),
  );
}

function draftItem(ctx: WorkflowContext, draft: DraftMessage): QueueItem {
  const approver = approverFor(ctx, draft);
  const address = ctx.store.files.get(ctx.tenantId, draft.fileId)?.address ?? "a file";
  const recipient = draft.to.split("<")[0]?.trim() ?? draft.to;
  return {
    id: `draft:${draft.id}`,
    fileId: draft.fileId,
    reason: "approve",
    summary: `A follow-up to ${recipient} for ${address} is drafted. Nothing is sent until you approve it.`,
    dueAt: todayLocal(),
    ownerId: approver?.id ?? "nobody",
    ownerName: approver?.name ?? "Unassigned",
    ownerRole: approver?.role ?? "closer",
    href: `/files/${draft.fileId}#follow-ups`,
    actionLabel: ACTIONS.approve,
  };
}

function feeItems(ctx: WorkflowContext): QueueItem[] {
  const closer = staff(ctx).find((user) => user.role === "closer");
  return ctx.store.files.list(ctx.tenantId).flatMap((file): QueueItem[] => {
    const view = buildSettlement(ctx, file.id);
    if (!view.ok || view.value.fees.cureOutstandingCents <= 0) return [];
    const fees = view.value.fees.display;
    return [
      {
        id: `settlement:${file.id}:fees`,
        fileId: file.id,
        reason: "over-limit",
        summary: `Recording fees ${fees.tenFinal} are ${fees.tenOver} over the 10% limit of ${fees.tenLimit}. A ${fees.cureOutstanding} credit is needed.`,
        dueAt: isUnknownClosing(file.closingDate) ? null : file.closingDate,
        ownerId: closer?.id ?? "nobody",
        ownerName: closer?.name ?? "Unassigned",
        ownerRole: "closer",
        href: `/files/${file.id}/settlement`,
        actionLabel: ACTIONS["over-limit"],
      },
    ];
  });
}

function newFileItems(ctx: WorkflowContext): QueueItem[] {
  const pat = staff(ctx).find((user) => user.role === "processor");
  return ctx.store.files
    .list(ctx.tenantId)
    .filter((file) => file.stage === "intake")
    .filter((file) =>
      ctx.store.documents
        .list(ctx.tenantId)
        .some((doc) => doc.fileId === file.id && doc.kind === "purchase-contract"),
    )
    .map((file) => ({
      id: `new-file:${file.id}`,
      fileId: file.id,
      reason: "new-file",
      summary: `The contract for ${file.address} is here. Confirm what was read to start the checklist.`,
      dueAt: todayLocal(),
      ownerId: pat?.id ?? "nobody",
      ownerName: pat?.name ?? "Unassigned",
      ownerRole: "processor",
      href: `/files/new?file=${file.id}`,
      actionLabel: ACTIONS["new-file"],
    }));
}

/**
 * Everything waiting on a person: the open queue, drafts waiting for approval, fee limits to fix
 * and contracts to confirm. Quiet "still needed later" items stay on their file. When the inbox
 * already holds a payment change, the matching document item is not shown a second time.
 */
export function buildQueueItems(ctx: WorkflowContext): QueueItem[] {
  const open = openQueue(ctx);
  const heldByInbox = new Set(
    open.filter((entry) => entry.id.startsWith(INBOX)).map((entry) => entry.fileId),
  );
  const entries = open.filter(
    (entry) =>
      !(entry.source.type === "requirement" && entry.severity === "low") &&
      !(entry.id.startsWith(CHANGED) && heldByInbox.has(entry.fileId)),
  );
  return [
    ...entries.map((entry) => fromEntry(ctx, entry)),
    ...openDrafts(ctx)
      .filter((draft) => draft.status === "draft")
      .map((draft) => draftItem(ctx, draft)),
    ...feeItems(ctx),
    ...newFileItems(ctx),
  ];
}
