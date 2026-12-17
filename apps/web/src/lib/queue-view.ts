import type { QueueItem, QueueReason, StatusTone } from "./demo-data";
import { dueLabel, formatDayDate } from "./format";

export type ReasonChip = {
  label: string;
  tone: StatusTone | "info";
  rank: number;
  group: "risk" | "approval";
};

/** Risks come before approvals. Held money comes before everything. */
export const REASONS: Record<QueueReason, ReasonChip> = {
  held: { label: "Held", tone: "held", rank: 0, group: "risk" },
  mismatch: { label: "Mismatch", tone: "review", rank: 1, group: "risk" },
  "over-limit": { label: "Over limit", tone: "review", rank: 2, group: "risk" },
  approve: { label: "Approve", tone: "info", rank: 3, group: "approval" },
  "new-file": { label: "New file", tone: "waiting", rank: 4, group: "approval" },
};

export type QueueFilter = "all" | "approvals" | "risks";

/** Most urgent first: reason, then the sooner due time, then the sooner closing. */
export function rankQueue(
  items: readonly QueueItem[],
  closesOn: (fileId: string) => string,
): QueueItem[] {
  return [...items].sort(
    (a, b) =>
      REASONS[a.reason].rank - REASONS[b.reason].rank ||
      a.dueAt.localeCompare(b.dueAt) ||
      closesOn(a.fileId).localeCompare(closesOn(b.fileId)) ||
      a.id.localeCompare(b.id),
  );
}

export function filterQueue(items: readonly QueueItem[], filter: QueueFilter): QueueItem[] {
  if (filter === "all") return [...items];
  const group = filter === "risks" ? "risk" : "approval";
  return items.filter((item) => REASONS[item.reason].group === group);
}

export function queueCounts(items: readonly QueueItem[]): Record<QueueFilter, number> {
  return {
    all: items.length,
    approvals: filterQueue(items, "approvals").length,
    risks: filterQueue(items, "risks").length,
  };
}

export type QueueRow = {
  id: string;
  href: string;
  address: string;
  reasonLabel: string;
  reasonTone: ReasonChip["tone"];
  group: ReasonChip["group"];
  summary: string;
  due: string;
  dueUrgent: boolean;
  closes: string;
  owner: string;
  actionLabel: string;
};

export type QueueLookup = {
  address: (fileId: string) => string;
  closesOn: (fileId: string) => string;
  owner: (ownerId: string) => string;
};

/** Turn ranked queue items into the plain fields a row needs. */
export function buildQueueRows(
  items: readonly QueueItem[],
  lookup: QueueLookup,
  now: string,
): QueueRow[] {
  return items.map((item) => {
    const reason = REASONS[item.reason];
    const due = dueLabel(item.dueAt, now);
    return {
      id: item.id,
      href: item.href,
      address: lookup.address(item.fileId),
      reasonLabel: reason.label,
      reasonTone: reason.tone,
      group: reason.group,
      summary: item.summary,
      due: due.text,
      dueUrgent: due.urgent,
      closes: `Closes ${formatDayDate(lookup.closesOn(item.fileId))}`,
      owner: lookup.owner(item.ownerId),
      actionLabel: item.actionLabel,
    };
  });
}

/** Keyboard selection for the queue: j or ArrowDown moves down, k or ArrowUp moves up. */
export function moveSelection(index: number, key: string, count: number): number {
  if (count <= 0) return 0;
  if (key === "j" || key === "ArrowDown") return Math.min(index + 1, count - 1);
  if (key === "k" || key === "ArrowUp") return Math.max(index - 1, 0);
  return index;
}

/** True for keys the queue handles, so listeners can ignore everything else. */
export function isQueueKey(key: string): boolean {
  return key === "j" || key === "k" || key === "Enter";
}
