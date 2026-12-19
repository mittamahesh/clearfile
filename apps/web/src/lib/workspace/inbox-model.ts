import { getEmail } from "@clearfile/fixtures";
import type { InboxOutcome, InboxRecord, WorkflowContext } from "@clearfile/workflows";
import { wallTime } from "./basics";
import { documentName } from "./documents";
import { type Labelled, UNMATCHED_MAIL } from "./types";

export const OUTCOME_CHIPS: Record<InboxOutcome, Labelled> = {
  attached: { tone: "clear", label: "Attached" },
  "needs-person": { tone: "review", label: "Needs a person" },
  held: { tone: "held", label: "Held" },
};

export type InboxRow = {
  emailId: string;
  from: string;
  subject: string;
  receivedAt: string;
  outcome: InboxOutcome;
  chip: Labelled;
  fileId: string | null;
  address: string | null;
  /** The file's address, or "Unmatched mail" when the email belongs to no file. */
  fileLabel: string;
  /** The reason, in one sentence. */
  reason: string;
  warnings: string[];
};

export type InboxDetail = InboxRow & {
  body: string | null;
  /** The classifier's one-line summary of the email. Empty when the model answer was unusable. */
  summary: string;
  fromName: string | null;
  confidence: number;
  category: string;
  reasons: string[];
  candidates: { fileId: string; address: string; score: number; reasons: string[] }[];
  attachments: { id: string; name: string }[];
  queueItem: { id: string; open: boolean; closedNote: string | null } | null;
  wasHeld: boolean;
};

function warningsOf(record: InboxRecord): string[] {
  const out: string[] = [];
  if (record.classification.phishing) {
    out.push("Looks like phishing. Do not click links or reply.");
  }
  if (record.classification.wireChange) {
    out.push(
      "Asks to change payment instructions. Payment stays held until a person calls a number already on file.",
    );
  }
  return out;
}

function addressOf(ctx: WorkflowContext, fileId: string | null): string | null {
  return fileId === null ? null : (ctx.store.files.get(ctx.tenantId, fileId)?.address ?? null);
}

/**
 * One sentence on why the email went where it did. Matched mail says what matched; mail that went
 * to a person says why. The recorded one-line summary is only a last resort.
 */
function reasonOf(record: InboxRecord): string {
  const { reasons, summary } = record.classification;
  const line = record.outcome === "attached" ? reasons[0] : reasons.at(-1);
  return line ?? (summary || "No reason was recorded.");
}

export function inboxRow(ctx: WorkflowContext, record: InboxRecord): InboxRow {
  return {
    emailId: record.emailId,
    from: record.fromAddress,
    subject: record.subject,
    receivedAt: wallTime(record.receivedAt),
    outcome: record.outcome,
    chip: OUTCOME_CHIPS[record.outcome],
    fileId: record.fileId,
    address: addressOf(ctx, record.fileId),
    fileLabel: addressOf(ctx, record.fileId) ?? UNMATCHED_MAIL,
    reason: reasonOf(record),
    warnings: warningsOf(record),
  };
}

/** Newest first. */
export function inboxRows(ctx: WorkflowContext): InboxRow[] {
  return Object.values(ctx.ledger.inbox)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.emailId.localeCompare(b.emailId))
    .map((record) => inboxRow(ctx, record));
}

function bodyOf(emailId: string): { body: string; fromName: string } | null {
  try {
    const mail = getEmail(emailId);
    return { body: mail.body, fromName: mail.from.name };
  } catch {
    return null;
  }
}

export function inboxDetail(ctx: WorkflowContext, emailId: string): InboxDetail | null {
  const record = ctx.ledger.inbox[emailId];
  if (record === undefined) return null;
  const cls = record.classification;
  const mail = bodyOf(emailId);
  const resolved =
    record.queueItemId === null ? undefined : ctx.ledger.resolvedQueue[record.queueItemId];
  return {
    ...inboxRow(ctx, record),
    body: mail?.body ?? null,
    summary: cls.summary,
    fromName: mail?.fromName ?? null,
    confidence: Math.round(cls.confidence * 100),
    category: cls.category,
    reasons: cls.reasons,
    candidates: cls.candidates.map((c) => ({
      fileId: c.fileId,
      address: addressOf(ctx, c.fileId) ?? c.fileId,
      score: Math.round(c.score * 100),
      reasons: c.reasons,
    })),
    attachments: record.documentIds
      .map((id) => ctx.store.documents.get(ctx.tenantId, id))
      .flatMap((doc) =>
        doc === undefined || doc.id.startsWith("doc-email-")
          ? []
          : [{ id: doc.id, name: documentName(doc) }],
      ),
    queueItem:
      record.queueItemId === null
        ? null
        : {
            id: record.queueItemId,
            open: resolved === undefined,
            closedNote: resolved?.note ?? null,
          },
    wasHeld: cls.hold,
  };
}
