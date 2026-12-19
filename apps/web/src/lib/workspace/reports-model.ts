import { STAGES } from "@clearfile/core";
import { openDrafts, type WorkflowContext } from "@clearfile/workflows";
import { daysBetween, plural } from "../format";
import { STAGE_STEPS } from "../stages";
import { todayLocal } from "./basics";
import { buildQueueItems } from "./queue-model";

export type ReportsModel = {
  filesByStage: { stage: string; count: number }[];
  totalFiles: number;
  queueAges: { label: string; count: number }[];
  queueTotal: number;
  drafts: { id: string; address: string; to: string; subject: string }[];
  reads: {
    documents: number;
    values: number;
    byThreeReads: number;
    byAPerson: number;
    waitingForAPerson: number;
  };
};

/** Where an open item is against its date: late by days, due soon, or no date. */
export function ageBucket(dueAt: string | null, today: string): string {
  if (dueAt === null) return "No date";
  const late = daysBetween(dueAt, today);
  if (late <= 0) return late === 0 ? "Due today" : "Not yet due";
  if (late <= 3) return "1 to 3 days late";
  return "4 or more days late";
}

const BUCKET_ORDER = [
  "4 or more days late",
  "1 to 3 days late",
  "Due today",
  "Not yet due",
  "No date",
];

export function buildReports(ctx: WorkflowContext): ReportsModel {
  const files = ctx.store.files.list(ctx.tenantId);
  const queue = buildQueueItems(ctx);
  const readings = Object.values(ctx.ledger.readings);
  const fields = readings.flatMap((reading) => Object.values(reading.fields));
  const byPerson = fields.filter((f) => f.resolvedBy !== undefined).length;
  const byReads = fields.filter(
    (f) => f.resolvedBy === undefined && f.value.status === "accepted",
  ).length;
  return {
    filesByStage: STAGES.map((stage, index) => ({
      stage: STAGE_STEPS[index]?.label ?? stage,
      count: files.filter((file) => file.stage === stage).length,
    })),
    totalFiles: files.length,
    queueAges: BUCKET_ORDER.map((label) => ({
      label,
      count: queue.filter((item) => ageBucket(item.dueAt, todayLocal()) === label).length,
    })),
    queueTotal: queue.length,
    drafts: openDrafts(ctx)
      .filter((draft) => draft.status === "draft")
      .map((draft) => ({
        id: draft.id,
        address: ctx.store.files.get(ctx.tenantId, draft.fileId)?.address ?? "a file",
        to: draft.to.split("<")[0]?.trim() ?? draft.to,
        subject: draft.subject,
      })),
    reads: {
      documents: readings.length,
      values: fields.length,
      byThreeReads: byReads,
      byAPerson: byPerson,
      waitingForAPerson: fields.length - byReads - byPerson,
    },
  };
}

export function readsSentence(reads: ReportsModel["reads"]): string {
  if (reads.values === 0) return "No document has been read yet.";
  return `${plural(reads.documents, "document")} read. ${reads.byThreeReads} of ${plural(reads.values, "value")} were accepted because all three reads agreed.`;
}
