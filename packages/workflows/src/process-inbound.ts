import {
  classifyInbound,
  type FileSummary,
  type InboundClassification,
  type ModelTransport,
} from "@clearfile/ai";
import type { Document, Role, Severity, TitleFile } from "@clearfile/core";
import type { InboundMail } from "./adapters";
import { raiseItem } from "./queue-sync";
import {
  type InboxOutcome,
  type InboxRecord,
  instructionsFor,
  SYSTEM_ACTOR,
  UNFILED,
  type WorkflowContext,
} from "./state";

/** What the classifier needs to know about each open file. */
export function fileSummaries(ctx: WorkflowContext): FileSummary[] {
  return ctx.store.files.list(ctx.tenantId).map((file) => {
    const facts = ctx.ledger.facts[file.id];
    return {
      id: file.id,
      propertyAddress: file.address,
      parties: file.parties
        .filter((p) => p.role !== "lender" && p.role !== "payoffLender")
        .map((p) => p.name),
      lender: facts?.lenderName ?? null,
      loanNumber: facts?.loanNumber ?? null,
      ...(facts ? { orderNumber: facts.orderNumber } : {}),
    };
  });
}

function emailNote(ctx: WorkflowContext, mail: InboundMail, fileId: string): Document {
  return {
    id: `doc-email-${mail.id}`,
    tenantId: ctx.tenantId,
    fileId,
    kind: "other",
    pages: [
      [
        `Email: ${mail.subject}`,
        `From: ${mail.from.name} <${mail.from.address}>`,
        ...mail.body.split("\n"),
      ],
    ],
  };
}

function attach(ctx: WorkflowContext, mail: InboundMail, file: TitleFile): string[] {
  const docs: Document[] = [
    emailNote(ctx, mail, file.id),
    ...mail.attachments.map((a) => ({ ...a, tenantId: ctx.tenantId, fileId: file.id })),
  ];
  for (const doc of docs) {
    if (ctx.store.documents.get(ctx.tenantId, doc.id) !== undefined) continue;
    ctx.store.documents.put(ctx.tenantId, doc);
    ctx.ledger.docMeta[doc.id] = { receivedAt: mail.receivedAt, emailId: mail.id };
  }
  return docs.map((d) => d.id);
}

interface Plan {
  reason: string;
  owner: Role;
  severity: Severity;
}

function planFor(
  mail: InboundMail,
  file: TitleFile | undefined,
  cls: InboundClassification,
  names: (fileId: string) => string,
): Plan {
  if (cls.phishing) {
    const why = cls.reasons.find((r) => r.startsWith("Phishing")) ?? "";
    return {
      owner: "manager",
      severity: "high",
      reason: `Possible phishing from ${mail.from.address}: "${mail.subject}". ${why} Do not click links or reply.`,
    };
  }
  if (cls.wireChange) {
    return {
      owner: "closer",
      severity: "high",
      reason: `Payment instructions changed by email${file ? ` for ${file.address}` : ""}. Payment is held until a person calls the number already on file.`,
    };
  }
  const options = cls.candidates.slice(0, 2).map((c) => names(c.fileId));
  return {
    owner: "processor",
    severity: "high",
    reason: `Email from ${mail.from.address} ("${mail.subject}") does not clearly belong to one file.${options.length > 0 ? ` Closest: ${options.join(" or ")}.` : ""} Choose the file.`,
  };
}

/**
 * Sorts one inbound email. A clear match is attached to its file (the email as a note, its
 * attachments as documents). Anything unclear, low-confidence, phishing or a payment change goes
 * to the queue as a high-severity item for a named person. Nothing here can send anything.
 */
export async function processInbound(
  ctx: WorkflowContext,
  mail: InboundMail,
  transport: ModelTransport,
): Promise<InboxRecord> {
  const seen = ctx.ledger.inbox[mail.id];
  if (seen !== undefined) return seen;
  const summaries = fileSummaries(ctx);
  const cls = await classifyInbound(
    { id: mail.id, from: mail.from, subject: mail.subject, body: mail.body },
    summaries,
    transport,
  );
  const matched = cls.fileId === null ? undefined : ctx.store.files.get(ctx.tenantId, cls.fileId);
  const documentIds = matched && !cls.phishing ? attach(ctx, mail, matched) : [];
  const attached = documentIds.length > 0;
  const outcome: InboxOutcome = cls.hold ? "held" : attached ? "attached" : "needs-person";
  const needsItem = cls.hold || !attached;
  let queueItemId: string | null = null;
  if (needsItem) {
    const plan = planFor(
      mail,
      matched,
      cls,
      (id) => ctx.store.files.get(ctx.tenantId, id)?.address ?? id,
    );
    queueItemId = raiseItem(ctx, {
      id: `queue:inbox:${mail.id}`,
      // Mail with no clear file never borrows a best guess: it is unfiled until a person chooses.
      fileId: matched?.id ?? UNFILED,
      reason: plan.reason,
      severity: plan.severity,
      owner: plan.owner,
      source: { type: "conflict", id: `inbox:${mail.id}` },
    }).id;
  }
  if (matched && attached && cls.wireChange && !cls.phishing) {
    const instructions = instructionsFor(ctx, matched.id);
    instructions.changePending = true;
    instructions.changedAt = mail.receivedAt;
  }
  const record: InboxRecord = {
    emailId: mail.id,
    fromAddress: mail.from.address,
    subject: mail.subject,
    receivedAt: mail.receivedAt,
    classification: cls,
    outcome,
    fileId: attached ? (matched?.id ?? null) : null,
    documentIds,
    queueItemId,
  };
  ctx.ledger.inbox[mail.id] = record;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: SYSTEM_ACTOR,
    action: `inbox.${outcome}`,
    subject: { type: "email", id: mail.id },
    before: null,
    after: attached
      ? `attached to ${matched?.address} (confidence ${cls.confidence})${cls.hold ? ", held" : ""}`
      : `sent to a person: ${cls.reasons.at(-1) ?? "no clear file"}`,
  });
  return record;
}
