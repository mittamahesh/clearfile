import {
  type Approval,
  ApprovalSchema,
  type AuditEvent,
  AuditEventSchema,
  createContext,
  createMemoryStore,
  type Deps,
  type Document,
  DocumentSchema,
  type DraftMessage,
  DraftMessageSchema,
  GENESIS_HASH,
  type QueueItem,
  QueueItemSchema,
  type Requirement,
  RequirementSchema,
  systemDeps,
  type Tenant,
  TenantSchema,
  type TitleFile,
  TitleFileSchema,
  type User,
  UserSchema,
  verifyChain,
} from "@clearfile/core";
import { z } from "zod";
import { decodeLedger, encodeLedger } from "./snapshot-codec";
import type { Ledger, WorkflowContext } from "./state";

/** The version of the saved document's envelope. Change it only with a migration (ADR 0014). */
export const SNAPSHOT_SCHEMA = 1;
/** Every version this server can read. Any other fails closed. */
export const SUPPORTED_SNAPSHOT_SCHEMAS: readonly number[] = [SNAPSHOT_SCHEMA];

/** One tenant's whole workspace as plain JSON: the store's records, the ledger and the audit chain. */
export type WorkspaceSnapshot = {
  schema: typeof SNAPSHOT_SCHEMA;
  tenant: Tenant;
  users: User[];
  files: TitleFile[];
  documents: Document[];
  requirements: Requirement[];
  queueItems: QueueItem[];
  drafts: DraftMessage[];
  approvals: Approval[];
  audit: AuditEvent[];
  /** The newest audit hash, kept beside the chain so events cut off the end are noticed. */
  auditHead: string;
  /** Order-exact encoding of the ledger (see snapshot-codec.ts). */
  ledger: unknown;
};

/** A saved workspace that cannot be read back. The server refuses to run on it. */
export class SnapshotFormatError extends Error {
  constructor(
    readonly kind: "schema" | "shape" | "audit",
    message: string,
  ) {
    super(message);
    this.name = "SnapshotFormatError";
  }
}

const record = z.record(z.string(), z.unknown());
const Envelope = z.object({
  schema: z.number(),
  tenant: TenantSchema,
  users: z.array(UserSchema),
  files: z.array(TitleFileSchema),
  documents: z.array(DocumentSchema),
  requirements: z.array(RequirementSchema),
  queueItems: z.array(QueueItemSchema),
  drafts: z.array(DraftMessageSchema),
  approvals: z.array(ApprovalSchema),
  audit: z.array(AuditEventSchema),
  auditHead: z.string(),
  ledger: z.unknown(),
});

const LedgerShape = z.object({
  readings: record,
  docMeta: record,
  inbox: record,
  flags: record,
  resolvedQueue: record,
  assignments: record,
  instructions: record,
  contacts: record,
  chases: record,
  mail: record,
  facts: record,
  trust: record,
});

/** Copies everything out of the live workspace. Nothing in the result is shared with it. */
export function exportWorkspace(ctx: WorkflowContext): WorkspaceSnapshot {
  const tenant = ctx.store.tenants.get(ctx.tenantId);
  if (tenant === undefined) throw new Error("The workspace has no tenant to save.");
  const t = ctx.tenantId;
  const audit = ctx.store.audit.list(t);
  return {
    schema: SNAPSHOT_SCHEMA,
    tenant,
    users: ctx.store.users.list(t),
    files: ctx.store.files.list(t),
    documents: ctx.store.documents.list(t),
    requirements: ctx.store.requirements.list(t),
    queueItems: ctx.store.queueItems.list(t),
    drafts: ctx.store.drafts.list(t),
    approvals: ctx.store.approvals.list(t),
    audit,
    auditHead: audit.at(-1)?.hash ?? GENESIS_HASH,
    ledger: encodeLedger(ctx.ledger),
  };
}

function readLedger(encoded: unknown): Ledger {
  const ledger = decodeLedger(encoded);
  // A workspace saved before mail existed has no mail records. That is the same as none: read it
  // as empty here, so schema 1 stays readable and nothing is migrated.
  if (typeof ledger === "object" && ledger !== null && !("mail" in ledger)) {
    (ledger as Record<string, unknown>).mail = {};
  }
  if (!LedgerShape.safeParse(ledger).success) {
    throw new SnapshotFormatError("shape", "The saved workspace has a damaged ledger.");
  }
  return ledger as Ledger;
}

/**
 * Builds a fresh workspace from a snapshot, as a copy. It fails closed: an unknown schema version,
 * a record that does not match its contract, another tenant's record, or an audit chain that does
 * not verify (an edited, missing, reordered or cut-off event) is refused, never repaired.
 */
export function importWorkspace(snapshot: unknown, deps: Deps = systemDeps): WorkflowContext {
  const schema =
    typeof snapshot === "object" && snapshot !== null
      ? (snapshot as { schema?: unknown }).schema
      : undefined;
  if (typeof schema !== "number" || !SUPPORTED_SNAPSHOT_SCHEMAS.includes(schema)) {
    throw new SnapshotFormatError(
      "schema",
      `The saved workspace uses format ${String(schema)}, which this server does not understand.`,
    );
  }
  const parsed = Envelope.safeParse(snapshot);
  if (!parsed.success) {
    throw new SnapshotFormatError("shape", "The saved workspace is damaged and cannot be read.");
  }
  const data = parsed.data;
  const tenantId = data.tenant.id;
  const store = createMemoryStore();
  try {
    store.tenants.put(data.tenant);
    for (const item of data.users) store.users.put(tenantId, item);
    for (const item of data.files) store.files.put(tenantId, item);
    for (const item of data.documents) store.documents.put(tenantId, item);
    for (const item of data.requirements) store.requirements.put(tenantId, item);
    for (const item of data.queueItems) store.queueItems.put(tenantId, item);
    for (const item of data.drafts) store.drafts.put(tenantId, item);
    for (const item of data.approvals) store.approvals.put(tenantId, item);
    for (const event of data.audit) store.audit.append(tenantId, event);
  } catch {
    throw new SnapshotFormatError("shape", "The saved workspace mixes up its records.");
  }
  const chain = verifyChain(data.audit, { expectedHead: data.auditHead });
  if (!chain.ok) {
    throw new SnapshotFormatError(
      "audit",
      `The saved audit trail does not check out (${chain.reason}, at event ${chain.index}).`,
    );
  }
  return { ...createContext(store, deps), tenantId, ledger: readLedger(data.ledger) };
}
