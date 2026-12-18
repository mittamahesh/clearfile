import { FIELDS_BY_KIND, type FieldDef, type FieldType } from "@clearfile/ai";
import type { Document } from "@clearfile/core";
import { parseMoney } from "@clearfile/rules";
import { buildSettlement, type FieldReading, type WorkflowContext } from "@clearfile/workflows";
import { formatCents, formatFullDate, plural } from "../format";
import { datesInText } from "../highlight";
import { choiceLabel } from "./choice-labels";
import { documentTitle, flagQueueItemId, flagsOn } from "./documents";
import { actorName } from "./team";
import type { Labelled } from "./types";

export type FieldStatus = "accepted" | "needs-human" | "unknown";

export type CandidateRow = {
  /** Which read said it, from 1. */
  read: number;
  value: string;
  display: string;
  quote: string | null;
  page: number | null;
  verified: boolean;
  problem: string | null;
};

export type Focus = { page: number; quote: string };

export type FieldRow = {
  key: string;
  label: string;
  type: FieldType;
  hint: string;
  status: FieldStatus;
  chip: Labelled;
  /** The trusted value as it should read on screen, or "Unknown". Unknown is never zero. */
  display: string;
  value: string | null;
  reads: { agree: number; of: number };
  /** One line under the value: where it came from, or why it needs a person. */
  detail: string;
  /** Where to draw the highlight when this row is picked. */
  focus: Focus | null;
  /** True when the highlight is the line that probably holds it, not a quote an AI gave. */
  focusIsGuess: boolean;
  candidates: CandidateRow[];
  /** For a choice field, every answer the document can give, in plain words. Otherwise empty. */
  options: { value: string; label: string }[];
  /** Dates printed near the value, offered as one-click choices. */
  suggestions: { value: string; label: string }[];
  resolved: { by: string; at: string; note: string } | null;
  /** A person may enter or choose a value here. */
  resolvable: boolean;
};

export type FlagRow = {
  queueItemId: string;
  reason: string;
  open: boolean;
  resolved: { by: string; note: string } | null;
};

export type PayoffSummary = {
  quoted: string;
  estimate: string | null;
  /** The gap between the letter and the estimate, always positive. */
  gap: string | null;
  gapDirection: "above" | "below" | null;
  perDiem: string | null;
  goodThrough: string | null;
  closing: string;
  extraDays: number;
  extraInterest: string | null;
  totalAtClosing: string | null;
  expiresBeforeClosing: boolean;
  warning: string | null;
};

export type ReviewModel = {
  documentId: string;
  fileId: string;
  title: string;
  /** `scan` marks a page a model transcribed from a picture: it may hold mistakes. */
  pages: { page: number; lines: string[]; scan: boolean }[];
  read: boolean;
  fields: FieldRow[];
  flags: FlagRow[];
  payoff: PayoffSummary | null;
  counts: { accepted: number; needsPerson: number };
};

/** The answer as a person reads it. `fieldKey` names the field so a choice shows in plain words. */
export function displayValue(type: FieldType, value: string, fieldKey = ""): string {
  switch (type) {
    case "choice":
      return choiceLabel(fieldKey, value);
    case "money": {
      const cents = parseMoney(value);
      return cents.ok ? formatCents(cents.value) : value;
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatFullDate(value) : value;
    case "routing":
      return `•••••${value.slice(-4)}`;
    case "last4":
      return `•••• ${value}`;
    default:
      return value;
  }
}

/** The first printed line that carries one of the field's cue words, as a best guess. */
function cueFocus(def: FieldDef, doc: Document): Focus | null {
  for (const [index, lines] of doc.pages.entries()) {
    const line = lines.find((text) => def.cues.some((cue) => cue.test(text)));
    if (line !== undefined) return { page: index + 1, quote: line };
  }
  return null;
}

function agreement(read: FieldReading, total: number): { agree: number; of: number } {
  const verified = read.ai.candidates.filter((c) => c.verified);
  const counts = new Map<string, number>();
  for (const c of verified) counts.set(c.value, (counts.get(c.value) ?? 0) + 1);
  const best =
    read.value.status === "accepted"
      ? (counts.get(String(read.value.value)) ?? 0)
      : Math.max(0, ...counts.values());
  return { agree: best, of: total };
}

function chipFor(status: FieldStatus, byPerson: boolean): Labelled {
  if (byPerson) return { tone: "clear", label: "Entered by a person" };
  if (status === "accepted") return { tone: "clear", label: "Accepted" };
  return status === "needs-human"
    ? { tone: "review", label: "Needs a person" }
    : { tone: "held", label: "Unknown" };
}

function fieldRow(
  ctx: WorkflowContext,
  doc: Document,
  def: FieldDef,
  read: FieldReading,
  totalReads: number,
): FieldRow {
  const status = read.value.status;
  const candidates = read.ai.candidates.map(
    (c): CandidateRow => ({
      read: c.readIndex + 1,
      value: c.value,
      display: displayValue(def.type, c.value, def.key),
      quote: c.quote,
      page: c.page,
      verified: c.verified,
      problem: c.problem,
    }),
  );
  const byPerson = read.resolvedBy !== undefined;
  const given = candidates.find((c) => c.verified && c.quote !== null && c.page !== null);
  const anyQuote = candidates.find((c) => c.quote !== null && c.page !== null);
  const picked = status === "accepted" && !byPerson ? read.value : (given ?? anyQuote);
  const quoted = picked?.quote ? { page: picked.page ?? 1, quote: picked.quote } : null;
  const guess = quoted === null ? cueFocus(def, doc) : null;
  const focus = quoted ?? guess;
  const value = status === "accepted" ? String(read.value.value) : null;
  let detail = read.ai.reason;
  if (byPerson) detail = `Entered by ${actorName(ctx, read.resolvedBy?.userId ?? "")}`;
  else if (status === "accepted") detail = `Page ${read.value.page}: “${read.value.quote}”`;
  return {
    key: def.key,
    label: def.label,
    type: def.type,
    hint: def.hint,
    status,
    chip: chipFor(status, byPerson),
    display: value === null ? "Unknown" : displayValue(def.type, value, def.key),
    value,
    reads: agreement(read, totalReads),
    detail,
    focus,
    focusIsGuess: guess !== null && focus === guess,
    candidates,
    options: (def.choices ?? []).map((c) => ({
      value: c.value,
      label: choiceLabel(def.key, c.value),
    })),
    suggestions:
      def.type === "date" && status !== "accepted" && focus !== null
        ? datesInText(focus.quote).map((iso) => ({ value: iso, label: formatFullDate(iso) }))
        : [],
    resolved: read.resolvedBy
      ? {
          by: actorName(ctx, read.resolvedBy.userId),
          at: read.resolvedBy.at,
          note: read.resolvedBy.note,
        }
      : null,
    resolvable: status !== "accepted",
  };
}

function payoffSummary(ctx: WorkflowContext, fileId: string): PayoffSummary | null {
  const built = buildSettlement(ctx, fileId);
  if (!built.ok) return null;
  const p = built.value.payoff;
  if (p.quotedCents === null) return null;
  const closing = built.value.closingDate;
  const gap = p.varianceCents;
  const expires = p.goodThrough !== null && p.goodThrough < closing;
  const parts: string[] = [];
  if (gap !== null && gap !== 0) {
    parts.push(
      `The amount is ${formatCents(Math.abs(gap))} ${gap > 0 ? "above" : "below"} the estimate`,
    );
  }
  if (expires && p.goodThrough !== null) {
    const days = p.extraDays;
    const when = days === 1 ? "a day before closing" : `${days} days before closing`;
    const tail = `the letter expires ${formatFullDate(p.goodThrough)}, ${when}`;
    parts.push(
      parts.length > 0 ? `and ${tail}` : `${tail.charAt(0).toUpperCase()}${tail.slice(1)}`,
    );
  }
  return {
    quoted: formatCents(p.quotedCents),
    estimate: p.estimateCents === null ? null : formatCents(p.estimateCents),
    gap: gap === null || gap === 0 ? null : formatCents(Math.abs(gap)),
    gapDirection: gap === null || gap === 0 ? null : gap > 0 ? "above" : "below",
    perDiem: p.perDiemCents === null ? null : formatCents(p.perDiemCents),
    goodThrough: p.goodThrough === null ? null : formatFullDate(p.goodThrough),
    closing: formatFullDate(closing),
    extraDays: p.extraDays,
    extraInterest: p.extraInterestCents === null ? null : formatCents(p.extraInterestCents),
    totalAtClosing: p.totalCents === null ? null : formatCents(p.totalCents),
    expiresBeforeClosing: expires,
    warning: parts.length > 0 ? `${parts.join(", ")}.` : null,
  };
}

/** What the review screen shows for one document: the pages, every field, flags and the payoff. */
export function buildReviewModel(ctx: WorkflowContext, documentId: string): ReviewModel | null {
  const doc = ctx.store.documents.get(ctx.tenantId, documentId);
  if (doc === undefined) return null;
  const reading = ctx.ledger.readings[documentId];
  const scanPages = ctx.ledger.docMeta[documentId]?.upload?.scanPages ?? [];
  const defs = FIELDS_BY_KIND[(reading?.aiKind ?? "") as keyof typeof FIELDS_BY_KIND] ?? [];
  const fields =
    reading === undefined
      ? []
      : defs.flatMap((def) => {
          const read = reading.fields[def.key];
          return read === undefined ? [] : [fieldRow(ctx, doc, def, read, reading.reads.length)];
        });
  const flags = flagsOn(ctx, documentId).map(({ flag, open }): FlagRow => {
    const done = ctx.ledger.resolvedQueue[flagQueueItemId(flag)];
    return {
      queueItemId: flagQueueItemId(flag),
      reason: flag.reason,
      open,
      resolved: done ? { by: actorName(ctx, done.by), note: done.note } : null,
    };
  });
  return {
    documentId,
    fileId: doc.fileId,
    title: documentTitle(ctx, doc),
    pages: doc.pages.map((lines, index) => ({
      page: index + 1,
      lines,
      scan: scanPages.includes(index + 1),
    })),
    read: reading !== undefined,
    fields,
    flags,
    payoff: reading?.aiKind === "payoff-letter" ? payoffSummary(ctx, doc.fileId) : null,
    counts: {
      accepted: fields.filter((f) => f.status === "accepted").length,
      needsPerson: fields.filter((f) => f.status !== "accepted").length,
    },
  };
}

export function reviewHeadline(model: ReviewModel): string {
  if (!model.read) return "Not read yet";
  const open = model.flags.filter((flag) => flag.open).length;
  const parts = [`${model.counts.accepted} of ${model.fields.length} values accepted`];
  if (model.counts.needsPerson > 0) parts.push(`${model.counts.needsPerson} for a person`);
  if (open > 0) parts.push(plural(open, "check"));
  return parts.join(" · ");
}
