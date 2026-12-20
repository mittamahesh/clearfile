import type { Requirement, TitleFile } from "@clearfile/core";
import {
  isSampleFile,
  openQueue,
  type QueueEntry,
  type WorkflowContext,
} from "@clearfile/workflows";
import { buildBrief } from "../brief";
import type { Headline } from "../brief/types";
import { daysBetween, formatShortDate } from "../format";
import { isHeld, stageIndexOf, todayLocal, wallTime } from "./basics";
import { buildClientView } from "./client-view";
import { documentRow, documentsOf, flagsOn } from "./documents";
import { fileOwner } from "./team";
import type { FileCard, FileDetail, Labelled, RequirementRow } from "./types";

const UNKNOWN_BRIEF: Headline = {
  kind: "not-ready",
  label: "Not ready: nothing checked yet",
  tone: "review",
  detail: "This file could not be checked.",
  fixCount: 0,
};

function joinNames(file: TitleFile, role: "buyer" | "seller"): string {
  const names = file.parties.filter((p) => p.role === role).map((p) => p.name);
  return names.length === 0 ? "Not listed" : names.join(" and ");
}

/** The last time a follow-up for this requirement went out, if one did. */
function lastAsked(ctx: WorkflowContext, req: Requirement): string | null {
  const sent = (ctx.ledger.chases[req.id] ?? [])
    .map((record) => ctx.store.drafts.get(ctx.tenantId, record.draftId))
    .filter((draft) => draft?.status === "sent" && draft.sentAt !== undefined)
    .map((draft) => wallTime(draft?.sentAt ?? "").slice(0, 10));
  return sent.at(-1) ?? null;
}

function hasDraftWaiting(ctx: WorkflowContext, req: Requirement): boolean {
  return (ctx.ledger.chases[req.id] ?? []).some(
    (record) => ctx.store.drafts.get(ctx.tenantId, record.draftId)?.status !== "sent",
  );
}

function openRequirementRow(ctx: WorkflowContext, req: Requirement): RequirementRow {
  const doc = documentsOf(ctx, req.fileId).find((d) => d.kind === req.documentKind);
  if (doc !== undefined && req.documentKind !== null) {
    const reading = ctx.ledger.readings[doc.id];
    if (reading === undefined) {
      return { id: req.id, label: req.label, state: "received", note: "Received, not read yet" };
    }
    const flag = flagsOn(ctx, doc.id).find((entry) => entry.open);
    const note = flag?.flag.reason ?? "A value on this document needs a person to settle it.";
    return { id: req.id, label: req.label, state: "review", note };
  }
  const today = todayLocal();
  const late = req.dueAt < today;
  const asked = lastAsked(ctx, req);
  let note = late
    ? `Overdue since ${formatShortDate(req.dueAt)}`
    : `Needed by ${formatShortDate(req.dueAt)}`;
  if (asked !== null) {
    const days = daysBetween(asked, today);
    note = `Asked ${formatShortDate(asked)}. ${days <= 0 ? "No reply yet." : `Day ${days} with no reply.`}`;
  }
  if (hasDraftWaiting(ctx, req)) note = `${note} A follow-up is drafted and waits for approval.`;
  return { id: req.id, label: req.label, state: "waiting", note };
}

export function requirementRows(ctx: WorkflowContext, fileId: string): RequirementRow[] {
  return ctx.store.requirements
    .list(ctx.tenantId)
    .filter((req) => req.fileId === fileId)
    .map((req): RequirementRow => {
      if (req.status === "satisfied") return { id: req.id, label: req.label, state: "done" };
      if (req.status === "waived") {
        return {
          id: req.id,
          label: req.label,
          state: "done",
          note: `Waived: ${req.waivedReason ?? "no reason given"}`,
        };
      }
      return openRequirementRow(ctx, req);
    });
}

function statusOfFile(
  ctx: WorkflowContext,
  file: TitleFile,
  requirements: RequirementRow[],
  open: readonly QueueEntry[],
): Labelled {
  if (file.stage === "post-closing") return { tone: "clear", label: "Closed" };
  if (isHeld(ctx, file.id)) return { tone: "held", label: "Held" };
  const needsPerson = open.filter(
    (item) => item.fileId === file.id && item.source.type === "conflict",
  );
  if (needsPerson.length > 0 || requirements.some((r) => r.state === "review")) {
    return { tone: "review", label: "Needs review" };
  }
  if (requirements.some((r) => r.state === "waiting" && r.note?.startsWith("Overdue"))) {
    return { tone: "waiting", label: "Waiting on others" };
  }
  return { tone: "clear", label: "On track" };
}

export function buildFileCard(
  ctx: WorkflowContext,
  file: TitleFile,
  open: readonly QueueEntry[] = openQueue(ctx),
): FileCard {
  const requirements = requirementRows(ctx, file.id);
  return {
    id: file.id,
    address: file.address,
    buyer: joinNames(file, "buyer"),
    seller: joinNames(file, "seller"),
    lender: ctx.ledger.facts[file.id]?.lenderName ?? "No lender listed",
    closesOn: file.closingDate,
    stageIndex: stageIndexOf(file),
    status: statusOfFile(ctx, file, requirements, open),
    brief: buildBrief(ctx, file.id)?.headline ?? UNKNOWN_BRIEF,
    owner: fileOwner(ctx, file),
    waiting: requirements.filter((r) => r.state === "waiting").length,
    ...(isSampleFile(ctx, file.id) ? { sample: true as const } : {}),
  };
}

export function listFileCards(ctx: WorkflowContext): FileCard[] {
  const open = openQueue(ctx);
  return ctx.store.files.list(ctx.tenantId).map((file) => buildFileCard(ctx, file, open));
}

export function buildFileDetail(ctx: WorkflowContext, fileId: string): FileDetail | null {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return null;
  const card = buildFileCard(ctx, file);
  const requirements = requirementRows(ctx, fileId);
  return {
    ...card,
    requirements,
    documents: documentsOf(ctx, fileId)
      .map((doc) => documentRow(ctx, doc))
      .sort((a, b) => b.receivedOn.localeCompare(a.receivedOn) || a.name.localeCompare(b.name)),
    client: buildClientView(ctx, file, card),
  };
}
