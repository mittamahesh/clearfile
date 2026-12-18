import { FIELDS_BY_KIND, type FieldDef } from "@clearfile/ai";
import { buildChecklist, can, ok, type Result, refuse, type User } from "@clearfile/core";
import { checkRoutingNumber, isValidIsoDate, parseMoney } from "@clearfile/rules";
import { afterReading } from "./process-document";
import { resolveQueueItem } from "./queue-sync";
import type { WorkflowContext } from "./state";

function entryProblem(def: FieldDef, value: string): string | null {
  switch (def.type) {
    case "choice":
      // Only one of the answers the document can give: a typo must not become a "choice".
      return def.choices === undefined || def.choices.some((choice) => choice.value === value)
        ? null
        : "Choose one of the listed answers";
    case "money":
      return parseMoney(value).ok ? null : "Enter an amount like 212400.18";
    case "date":
      return isValidIsoDate(value) ? null : "Enter a real date as YYYY-MM-DD";
    case "routing":
      return checkRoutingNumber(value).valid ? null : "That routing number fails its check digit";
    case "last4":
      return /^\d{4}$/.test(value) ? null : "Enter exactly four digits";
    default:
      return null;
  }
}

/**
 * A chosen closing date becomes the file's closing date. The due dates of its requirements are
 * worked out again from it (status and satisfied-by stay as they were); the three-day clock is
 * read from the file's closing date, so it follows. The change is written to the audit log.
 */
function applyClosingDate(ctx: WorkflowContext, user: User, fileId: string, date: string): void {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined || file.closingDate === date) return;
  const moved = { ...file, closingDate: date };
  ctx.store.files.put(ctx.tenantId, moved);
  const dueById = new Map(buildChecklist(moved).map((r) => [r.id, r.dueAt]));
  for (const req of ctx.store.requirements.list(ctx.tenantId)) {
    const dueAt = dueById.get(req.id);
    if (req.fileId === fileId && dueAt !== undefined) {
      ctx.store.requirements.put(ctx.tenantId, { ...req, dueAt });
    }
  }
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "file.closing-date-changed",
    subject: { type: "file", id: fileId },
    before: file.closingDate,
    after: date,
  });
}

/**
 * A person supplies or chooses the value for a field the reads could not settle. The AI's
 * candidates stay on record next to it. The entry is checked (a routing number must pass its
 * check digit) and written to the audit log; the queue and the checklist update.
 */
export function resolveField(
  ctx: WorkflowContext,
  user: User,
  documentId: string,
  field: string,
  rawValue: string,
  note = "",
): Result<string> {
  const reading = ctx.ledger.readings[documentId];
  const read = reading?.fields[field];
  if (reading === undefined || read === undefined) return refuse("That field was not read");
  if (!can(user, "requirement:update", { tenantId: ctx.tenantId, fileId: reading.fileId })) {
    return refuse(`A ${user.role} cannot enter values`);
  }
  const value = rawValue.trim();
  if (value === "") return refuse("Unknown is never zero: enter a value or leave it unknown");
  const def = FIELDS_BY_KIND[reading.aiKind as keyof typeof FIELDS_BY_KIND]?.find(
    (d) => d.key === field,
  );
  const problem = def === undefined ? null : entryProblem(def, value);
  if (problem !== null) return refuse(problem);
  const before = read.value.status;
  const at = ctx.deps.now();
  reading.fields[field] = {
    ai: read.ai,
    value: { value, quote: `Entered by ${user.name}`, page: 1, status: "accepted" },
    resolvedBy: { userId: user.id, at, note },
  };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "document.field-resolved",
    subject: { type: "document", id: documentId },
    before: `${field}: ${before}`,
    after: `${field} = ${value}${note ? ` (${note})` : ""}`,
  });
  if (reading.aiKind === "purchase-contract" && field === "closing_date") {
    applyClosingDate(ctx, user, reading.fileId, value);
  }
  afterReading(ctx, documentId);
  return ok(value);
}

/** A person closes a review item (for example a payoff that was above the estimate) with a note. */
export function resolveReview(
  ctx: WorkflowContext,
  user: User,
  queueItemId: string,
  note: string,
): Result<string> {
  const done = resolveQueueItem(ctx, user, queueItemId, note);
  if (!done.ok) return refuse(done.reason);
  const flag = ctx.ledger.flags[queueItemId.slice("queue:".length)];
  if (flag !== undefined) afterReading(ctx, flag.documentId);
  return ok(queueItemId);
}
