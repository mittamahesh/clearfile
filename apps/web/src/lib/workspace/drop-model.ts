import { FIELDS_BY_KIND } from "@clearfile/ai";
import { buildChecklist, type Document, type Requirement } from "@clearfile/core";
import type { ContactSuggestion } from "@clearfile/workflows";
import { openFlagsFor, suggestContacts, type WorkflowContext } from "@clearfile/workflows";
import { plural } from "../format";
import { documentsOf, documentTitle, flagsOn } from "./documents";
import { UPLOAD_KINDS } from "./upload-rules";

/** One document of a dropped stack, as the file shows it: what it is, what was read, what is left. */
export type DropRow = {
  id: string;
  name: string;
  /** What the assistant found it to be, or null when it could not tell. */
  kind: string | null;
  pages: number;
  tone: "clear" | "review";
  headline: string;
  /** The values nobody has settled yet, by name. */
  toCheck: string[];
  /** Why a person must look at it, in plain words. */
  note: string | null;
};

/** One line of the checklist a file will have, before it starts. A started file shows its own. */
export type ChecklistLine = {
  id: string;
  label: string;
  state: "will-tick" | "open";
  /** The plain reason, whichever the state. */
  reason: string;
};

export type DropSummary = {
  rows: DropRow[];
  checklist: ChecklistLine[];
  /** Said when the checklist cannot be previewed yet, or when a payoff letter has no requirement. */
  notes: string[];
  suggestions: ContactSuggestion[];
};

const kindLabel = (kind: string | undefined): string | null =>
  UPLOAD_KINDS.find((entry) => entry.value === kind)?.label ?? null;

/** Accepted and total values of a read document, and what the assistant said it was. */
export function readCounts(
  ctx: WorkflowContext,
  documentId: string,
): { accepted: number; total: number; label: string } {
  const reading = ctx.ledger.readings[documentId];
  const fields = Object.values(reading?.fields ?? {});
  return {
    accepted: fields.filter((f) => f.value.status === "accepted").length,
    total: fields.length,
    label: kindLabel(reading?.aiKind) ?? "a document",
  };
}

function unsettled(ctx: WorkflowContext, documentId: string): string[] {
  const reading = ctx.ledger.readings[documentId];
  if (reading === undefined) return [];
  const defs = FIELDS_BY_KIND[reading.aiKind as keyof typeof FIELDS_BY_KIND] ?? [];
  return Object.entries(reading.fields)
    .filter(([, field]) => field.value.status !== "accepted")
    .map(([key]) => defs.find((def) => def.key === key)?.label ?? key);
}

function rowOf(ctx: WorkflowContext, doc: Document): DropRow {
  const meta = ctx.ledger.docMeta[doc.id];
  const reading = ctx.ledger.readings[doc.id];
  const toCheck = unsettled(ctx, doc.id);
  const open = flagsOn(ctx, doc.id).filter((entry) => entry.open);
  const reasons = [
    ...(meta?.needsPerson === undefined ? [] : [meta.needsPerson]),
    ...open.map((entry) => entry.flag.reason),
  ];
  const clear = reasons.length === 0 && toCheck.length === 0 && reading !== undefined;
  const counts = readCounts(ctx, doc.id);
  return {
    id: doc.id,
    name: documentTitle(ctx, doc),
    kind: kindLabel(meta?.upload?.aiKind),
    pages: doc.pages.length,
    tone: clear ? "clear" : "review",
    headline:
      meta?.needsPerson !== undefined || reading === undefined
        ? "Needs a person"
        : `${counts.accepted} of ${counts.total} values read`,
    toCheck: meta?.needsPerson === undefined ? toCheck : [],
    note: reasons.length === 0 ? null : reasons.join(" "),
  };
}

const isClear = (ctx: WorkflowContext, documentId: string): boolean => {
  const reading = ctx.ledger.readings[documentId];
  return (
    reading !== undefined &&
    Object.values(reading.fields).every((f) => f.value.status === "accepted") &&
    openFlagsFor(ctx, documentId).length === 0
  );
};

function lineOf(ctx: WorkflowContext, req: Requirement): ChecklistLine {
  const base = { id: req.id, label: req.label };
  if (req.documentKind === null) {
    return { ...base, state: "open", reason: "A person confirms this one." };
  }
  if (req.documentKind === "wire-instructions") {
    return {
      ...base,
      state: "open",
      reason:
        "Only a phone call to the number on file can settle this. Reading a document never does.",
    };
  }
  const docs = documentsOf(ctx, req.fileId).filter(
    (doc) => doc.kind === req.documentKind && ctx.ledger.readings[doc.id] !== undefined,
  );
  if (docs.some((doc) => isClear(ctx, doc.id))) {
    return {
      ...base,
      state: "will-tick",
      reason: "Read and clear. It ticks when the file starts.",
    };
  }
  const first = docs[0];
  if (first !== undefined) {
    const left = unsettled(ctx, first.id).length + openFlagsFor(ctx, first.id).length;
    return {
      ...base,
      state: "open",
      reason: `Read, but ${plural(left, "thing")} need${left === 1 ? "s" : ""} a person before it counts.`,
    };
  }
  return { ...base, state: "open", reason: "Nothing on file for this yet." };
}

/** What the dropped documents did to a file: what each one is, what is left, what they name. */
export function buildDropSummary(ctx: WorkflowContext, fileId: string): DropSummary {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  const docs = documentsOf(ctx, fileId).filter(
    (doc) => ctx.ledger.docMeta[doc.id]?.upload?.dropped === true,
  );
  if (file === undefined || docs.length === 0) {
    return { rows: [], checklist: [], notes: [], suggestions: [] };
  }
  const started = file.stage !== "intake";
  const requirements = started
    ? ctx.store.requirements.list(ctx.tenantId).filter((req) => req.fileId === fileId)
    : buildChecklist(file);
  const notes: string[] = [];
  if (!started && requirements.length === 0) {
    notes.push("The checklist is built once the file has a closing date and the file starts.");
  }
  const hasPayoffLetter = docs.some((doc) => doc.kind === "payoff-letter");
  if (hasPayoffLetter && !requirements.some((req) => req.code === "payoff-letter")) {
    notes.push(
      "A payoff letter is on file, but this file has no payoff lender, so its checklist has no payoff item. The lender and the phone number to call back are entered by a person, never taken from the letter.",
    );
  }
  return {
    rows: docs.map((doc) => rowOf(ctx, doc)),
    // A started file already shows its own checklist, with the same reasons.
    checklist: started ? [] : requirements.map((req) => lineOf(ctx, req)),
    notes,
    suggestions: suggestContacts(ctx, fileId),
  };
}
