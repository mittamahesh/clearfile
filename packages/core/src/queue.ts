import { isResolved } from "./checklist";
import { addDays, dateOf, daysBetween, isUnknownClosing } from "./dates";
import type { ExtractedValue, QueueItem, Requirement, Severity, TitleFile } from "./schemas";
import { SEVERITIES } from "./schemas";

/** One value the AI read for a named field on a file. */
export interface NamedExtraction {
  tenantId: string;
  fileId: string;
  field: string;
  documentId: string;
  value: ExtractedValue;
}

export interface Conflict {
  id: string;
  tenantId: string;
  fileId: string;
  field: string;
  reason: string;
}

/**
 * A field is a conflict when any read is not accepted (unknown or needs a person)
 * or when accepted reads disagree. An unknown is never treated as zero or as agreement.
 */
export function detectConflicts(extractions: readonly NamedExtraction[]): Conflict[] {
  const groups = new Map<string, NamedExtraction[]>();
  for (const e of extractions) {
    const key = `${e.tenantId}\u0000${e.fileId}\u0000${e.field}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const conflicts: Conflict[] = [];
  for (const group of groups.values()) {
    const [first] = group as [NamedExtraction, ...NamedExtraction[]];
    const accepted = new Set(
      group.filter((g) => g.value.status === "accepted").map((g) => String(g.value.value)),
    );
    const unresolved = group.filter((g) => g.value.status !== "accepted");
    let reason: string | null = null;
    if (accepted.size > 1) {
      reason = `${first.field}: documents disagree (${[...accepted].sort().join(" vs ")})`;
    } else if (unresolved.length > 0) {
      reason = `${first.field}: ${unresolved.length} read(s) are unknown or need a person`;
    }
    if (reason !== null) {
      conflicts.push({
        id: `conflict:${first.fileId}:${first.field}`,
        tenantId: first.tenantId,
        fileId: first.fileId,
        field: first.field,
        reason,
      });
    }
  }
  return conflicts;
}

/** Days before closing when an exception turns critical. */
const CRITICAL_WINDOW_DAYS = 3;
/** Days ahead that count as "due soon". */
const DUE_SOON_DAYS = 2;

/** Closing within the critical window. A file with no closing date set is never "closing soon". */
function isClosingSoon(file: TitleFile, today: string): boolean {
  return (
    !isUnknownClosing(file.closingDate) &&
    daysBetween(today, file.closingDate) <= CRITICAL_WINDOW_DAYS
  );
}

function requirementItem(file: TitleFile, req: Requirement, today: string): QueueItem | null {
  if (isResolved(req)) return null;
  const overdue = req.dueAt < today;
  const closingSoon = isClosingSoon(file, today);
  let severity: Severity = "low";
  if (overdue && closingSoon) severity = "critical";
  else if (overdue) severity = "high";
  else if (req.dueAt <= addDays(today, DUE_SOON_DAYS)) severity = "medium";
  const reason = overdue
    ? `Overdue since ${req.dueAt}: ${req.label}`
    : `Still needed by ${req.dueAt}: ${req.label}`;
  return {
    id: `queue:${req.id}`,
    tenantId: req.tenantId,
    fileId: req.fileId,
    reason,
    severity,
    owner: req.ownerRole,
    dueAt: req.dueAt,
    source: { type: "requirement", id: req.id },
  };
}

/**
 * Exceptions for one file: every unresolved requirement (an unresolved waiver without a reason
 * counts as unresolved) and every conflict. `now` is an ISO timestamp, injected.
 */
export function buildQueue(
  file: TitleFile,
  requirements: readonly Requirement[],
  conflicts: readonly Conflict[],
  now: string,
): QueueItem[] {
  const today = dateOf(now);
  const items: QueueItem[] = [];
  const mine = (x: { tenantId: string; fileId: string }) =>
    x.tenantId === file.tenantId && x.fileId === file.id;
  for (const req of requirements.filter(mine)) {
    const item = requirementItem(file, req, today);
    if (item !== null) items.push(item);
  }
  const closingSoon = isClosingSoon(file, today);
  for (const c of conflicts.filter(mine)) {
    items.push({
      id: `queue:${c.id}`,
      tenantId: c.tenantId,
      fileId: c.fileId,
      reason: c.reason,
      severity: closingSoon ? "critical" : "high",
      owner: "processor",
      dueAt: null,
      source: { type: "conflict", id: c.id },
    });
  }
  return rankQueue(items);
}

/** Most severe first, then earliest due date (no date last), then id so the order is stable. */
export function rankQueue(items: readonly QueueItem[]): QueueItem[] {
  return [...items].sort((a, b) => {
    const bySeverity = SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);
    if (bySeverity !== 0) return bySeverity;
    if (a.dueAt !== b.dueAt) {
      if (a.dueAt === null) return 1;
      if (b.dueAt === null) return -1;
      return a.dueAt < b.dueAt ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
