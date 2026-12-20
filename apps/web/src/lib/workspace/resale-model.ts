import { POLICY_LABELS, RESALE_FIELDS } from "@clearfile/ai";
import { can, isUnknownClosing, type User } from "@clearfile/core";
import {
  buildFacts,
  type ChecklistRow,
  checkResale,
  type FlagEvidence,
  type PolicyStatusCode,
  type ResaleFlag,
  resaleOf,
  type WorkflowContext,
} from "@clearfile/workflows";
import { formatCents, formatFullDate, formatShortDate } from "../format";
import { type FactRow, rowOf, showValue } from "./resale-rows";
import { actorName } from "./team";
import type { StatusTone } from "./types";

export type PolicyRow = {
  id: string;
  label: string;
  number: FactRow;
  effective: FactRow;
  expiry: FactRow;
  limits: { label: string; amount: FactRow }[];
  status: { code: PolicyStatusCode; label: string; tone: StatusTone; note: string };
};

export type FlagRow = {
  /** Unique on the screen: a flag can repeat (two repeated documents). */
  id: string;
  code: string;
  tone: StatusTone;
  severityLabel: string;
  title: string;
  detail: string;
  evidence: (FlagEvidence & { display: string | null })[];
};

export type ResaleModel = {
  fileId: string;
  address: string;
  mayUpload: boolean;
  mayEnter: boolean;
  /** Null when nothing has been read on this file yet. */
  summary: null | {
    fileName: string;
    readOn: string;
    readBy: string;
    pages: number;
    scanPages: number;
    items: number;
    accepted: number;
    needsPerson: number;
    unknown: number;
  };
  certificate: FactRow[];
  fees: {
    rows: { id: string; amount: FactRow; description: FactRow; payee: FactRow }[];
    total: string | null;
    reason: string | null;
  };
  insured: FactRow | null;
  insuranceDate: FactRow | null;
  policies: PolicyRow[];
  checklist: (ChecklistRow & { tone: StatusTone; statusLabel: string })[];
  flags: FlagRow[];
};

const STATUS: Record<PolicyStatusCode, { label: string; tone: StatusTone }> = {
  expired: { label: "Expired", tone: "held" },
  "expires-before-closing": { label: "Ends before closing", tone: "held" },
  "expiring-soon": { label: "Ends soon", tone: "review" },
  unknown: { label: "End date not known", tone: "review" },
  "in-force": { label: "In force", tone: "clear" },
};

const SEVERITY: Record<ResaleFlag["severity"], { label: string; tone: StatusTone }> = {
  high: { label: "Look at this first", tone: "held" },
  medium: { label: "Check this", tone: "review" },
  info: { label: "For your information", tone: "waiting" },
};

const empty = (address: string, fileId: string, mayUpload: boolean): ResaleModel => ({
  fileId,
  address,
  mayUpload,
  mayEnter: false,
  summary: null,
  certificate: [],
  fees: { rows: [], total: null, reason: null },
  insured: null,
  insuranceDate: null,
  policies: [],
  checklist: [],
  flags: [],
});

/**
 * Everything the "Resale package" screen shows for one file. `today` is passed in (the viewer's
 * date), so the insurance flags never depend on the real clock inside this function. Reading only:
 * nothing here changes the workspace.
 */
export function buildResaleModel(
  ctx: WorkflowContext,
  fileId: string,
  actor: User,
  today: string,
): ResaleModel | null {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return null;
  const mayUpload = can(actor, "document:upload", { tenantId: ctx.tenantId, fileId });
  const record = resaleOf(ctx, fileId);
  if (record === undefined) return empty(file.address, fileId, mayUpload);
  const mayEnter = can(actor, "requirement:update", { tenantId: ctx.tenantId, fileId });
  const facts = buildFacts(record);
  const closing = isUnknownClosing(file.closingDate) ? null : file.closingDate.slice(0, 10);
  const checks = checkResale(facts, record.pages, { today, closingDate: closing });
  const row = (fact: Parameters<typeof rowOf>[1], type: Parameters<typeof rowOf>[2]) =>
    rowOf(ctx, fact, type, mayEnter);
  const certificate = RESALE_FIELDS.flatMap((field) => {
    const fact = facts.certificate[field.key];
    return fact === undefined ? [] : [row(fact, field.type)];
  });
  const states = certificate.map((entry) => entry.state);
  const total = checks.transferFees.totalCents;
  return {
    fileId,
    address: file.address,
    mayUpload,
    mayEnter,
    summary: {
      fileName: record.fileName,
      readOn: formatShortDate(record.readAt.slice(0, 10)),
      readBy: actorName(ctx, record.readBy),
      pages: record.pages.length,
      scanPages: record.scanPages.length,
      items: certificate.length,
      accepted: states.filter((state) => state === "accepted" || state === "entered").length,
      needsPerson: states.filter((state) => state === "needs-person").length,
      unknown: states.filter((state) => state === "unknown").length,
    },
    certificate,
    fees: {
      rows: facts.fees.map((fee) => ({
        id: fee.id,
        amount: row(fee.amount, "money"),
        description: row(fee.description, "text"),
        payee: row(fee.payee, "text"),
      })),
      total: total === null ? null : formatCents(total),
      reason: checks.transferFees.reason,
    },
    insured: row(facts.insured, "text"),
    insuranceDate: row(facts.certificateDate, "date"),
    policies: facts.policies.map((policy, index) => {
      const status = checks.insurance[index];
      const code = status?.code ?? "unknown";
      return {
        id: policy.id,
        label: POLICY_LABELS[policy.type],
        number: row(policy.policyNumber, "text"),
        effective: row(policy.effective, "date"),
        expiry: row(policy.expiry, "date"),
        limits: policy.limits.map((limit) => ({
          label: limit.label,
          amount: row(limit.amount, "money"),
        })),
        status: { code, ...STATUS[code], note: status?.note ?? "" },
      };
    }),
    checklist: checks.checklist.map((entry) => ({
      ...entry,
      statusLabel: entry.status === "seen" ? "Seen" : "Not seen in this package",
      tone: entry.status === "seen" ? "clear" : "waiting",
    })),
    flags: checks.flags.map((flag, index) => ({
      id: `${flag.code}-${index}`,
      code: flag.code,
      tone: SEVERITY[flag.severity].tone,
      severityLabel: SEVERITY[flag.severity].label,
      title: flag.title,
      detail: flag.detail,
      evidence: flag.evidence.map((item) => ({
        ...item,
        display: item.value === null ? null : showEvidence(item.value),
      })),
    })),
  };
}

/** A flag's evidence value, shown as a date or an amount when it looks like one. */
function showEvidence(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatFullDate(value);
  return /^\d+\.\d{2}$/.test(value) ? showValue("money", value) : value;
}
