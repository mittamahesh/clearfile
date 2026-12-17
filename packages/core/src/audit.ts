import { createHash } from "node:crypto";
import type { Deps } from "./deps";
import type { AuditEvent } from "./schemas";
import type { Store } from "./store";

/** The prevHash of the first event in a tenant's chain. */
export const GENESIS_HASH = "0".repeat(64);

type HashedFields = Omit<AuditEvent, "hash">;

/** sha256 over a fixed-order array of every field, so key order never matters. */
export function hashEvent(e: HashedFields): string {
  const material = JSON.stringify([
    e.id,
    e.tenantId,
    e.seq,
    e.actorId,
    e.action,
    e.subject.type,
    e.subject.id,
    e.before,
    e.after,
    e.at,
    e.prevHash,
  ]);
  return createHash("sha256").update(material).digest("hex");
}

export type ChainCheck = { ok: true } | { ok: false; index: number; reason: string };

export interface VerifyOptions {
  /** The hash of the newest event, kept somewhere else. Catches events cut off the end. */
  expectedHead?: string;
}

/**
 * Walks a tenant's events in order and detects any edit, deletion, insertion or reorder.
 * Cutting events off the end is only visible when `expectedHead` is given.
 */
export function verifyChain(
  events: readonly AuditEvent[],
  options: VerifyOptions = {},
): ChainCheck {
  let prev = GENESIS_HASH;
  for (const [index, event] of events.entries()) {
    if (event.seq !== index) return { ok: false, index, reason: "sequence gap or reorder" };
    if (event.prevHash !== prev) return { ok: false, index, reason: "broken link to previous" };
    const { hash, ...fields } = event;
    if (hashEvent(fields) !== hash) return { ok: false, index, reason: "event was edited" };
    prev = hash;
  }
  if (options.expectedHead !== undefined && options.expectedHead !== prev) {
    return { ok: false, index: events.length, reason: "events missing from the end" };
  }
  return { ok: true };
}

export interface AuditInput {
  tenantId: string;
  actorId: string;
  action: string;
  subject: { type: string; id: string };
  /** A short summary of the state before, or null. Never a full document or account number. */
  before: string | null;
  after: string | null;
}

export interface AuditLog {
  record(input: AuditInput): AuditEvent;
  list(tenantId: string): AuditEvent[];
  verify(tenantId: string): ChainCheck;
}

export function createAuditLog(store: Store, deps: Deps): AuditLog {
  return {
    record(input) {
      const chain = store.audit.list(input.tenantId);
      const fields: HashedFields = {
        id: deps.newId(),
        tenantId: input.tenantId,
        seq: chain.length,
        actorId: input.actorId,
        action: input.action,
        subject: input.subject,
        before: input.before,
        after: input.after,
        at: deps.now(),
        prevHash: chain.at(-1)?.hash ?? GENESIS_HASH,
      };
      const event: AuditEvent = { ...fields, hash: hashEvent(fields) };
      store.audit.append(input.tenantId, event);
      return event;
    },
    list: (tenantId) => store.audit.list(tenantId),
    verify: (tenantId) => verifyChain(store.audit.list(tenantId)),
  };
}
