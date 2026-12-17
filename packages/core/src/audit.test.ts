import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createAuditLog, GENESIS_HASH, hashEvent, verifyChain } from "./audit";
import { testDeps } from "./deps";
import { createMemoryStore } from "./memory-store";
import type { AuditEvent } from "./schemas";
import { TENANT_A, TENANT_B } from "./testing";

function logWith(n: number) {
  const store = createMemoryStore();
  const log = createAuditLog(store, testDeps());
  for (let i = 0; i < n; i += 1) {
    log.record({
      tenantId: TENANT_A,
      actorId: "user-pat",
      action: `step.${i}`,
      subject: { type: "file", id: "file-maple" },
      before: i === 0 ? null : `s${i - 1}`,
      after: `s${i}`,
    });
  }
  return { store, log, events: log.list(TENANT_A) };
}

describe("audit log", () => {
  it("chains events from the genesis hash", () => {
    const { events } = logWith(3);
    expect(events.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(events[0]?.prevHash).toBe(GENESIS_HASH);
    expect(events[1]?.prevHash).toBe(events[0]?.hash);
    expect(verifyChain(events)).toEqual({ ok: true });
  });

  it("records actor, action, subject, before, after and time", () => {
    const { events } = logWith(2);
    expect(events[1]).toMatchObject({
      actorId: "user-pat",
      action: "step.1",
      subject: { type: "file", id: "file-maple" },
      before: "s0",
      after: "s1",
      at: "2026-03-02T09:00:01.000Z",
    });
  });

  it("an empty chain verifies", () => {
    expect(verifyChain([])).toEqual({ ok: true });
  });

  it("detects an edited field", () => {
    const { events } = logWith(4);
    const tampered = events.map((e) => (e.seq === 2 ? { ...e, after: "something else" } : e));
    expect(verifyChain(tampered)).toEqual({ ok: false, index: 2, reason: "event was edited" });
  });

  it("detects an edit even when the hash is recomputed (next link breaks)", () => {
    const { events } = logWith(4);
    const edited = events[1] as AuditEvent;
    const { hash: _old, ...fields } = { ...edited, actorId: "someone-else" };
    const forged = events.map((e) => (e.seq === 1 ? { ...fields, hash: hashEvent(fields) } : e));
    expect(verifyChain(forged)).toEqual({ ok: false, index: 2, reason: "broken link to previous" });
  });

  it("detects a deleted event", () => {
    const { events } = logWith(4);
    const withoutSecond = events.filter((e) => e.seq !== 1);
    expect(verifyChain(withoutSecond).ok).toBe(false);
    expect(verifyChain(events.slice(1)).ok).toBe(false);
  });

  it("detects a reordered pair", () => {
    const { events } = logWith(4);
    const [a, b, c, d] = events as [AuditEvent, AuditEvent, AuditEvent, AuditEvent];
    expect(verifyChain([a, c, b, d]).ok).toBe(false);
  });

  it("detects a link that is wrong while the sequence is right", () => {
    const { events } = logWith(3);
    const [a, b, c] = events as [AuditEvent, AuditEvent, AuditEvent];
    const result = verifyChain([a, { ...b, prevHash: GENESIS_HASH }, c]);
    expect(result).toEqual({ ok: false, index: 1, reason: "broken link to previous" });
  });

  it("detects events cut off the end only with the expected head", () => {
    const { events } = logWith(4);
    const head = events.at(-1)?.hash;
    const truncated = events.slice(0, 3);
    expect(verifyChain(truncated).ok).toBe(true);
    expect(verifyChain(truncated, { expectedHead: head as string })).toEqual({
      ok: false,
      index: 3,
      reason: "events missing from the end",
    });
    expect(verifyChain(events, { expectedHead: head as string })).toEqual({ ok: true });
  });

  it("the store cannot be edited through returned copies", () => {
    const { store, log } = logWith(2);
    const copy = store.audit.list(TENANT_A);
    (copy[0] as AuditEvent).after = "hacked";
    expect(log.verify(TENANT_A)).toEqual({ ok: true });
  });

  it("keeps a separate chain per tenant", () => {
    const { store, log } = logWith(2);
    log.record({
      tenantId: TENANT_B,
      actorId: "user-b",
      action: "file.created",
      subject: { type: "file", id: "x" },
      before: null,
      after: "intake",
    });
    expect(log.list(TENANT_B)).toHaveLength(1);
    expect(log.list(TENANT_B)[0]?.prevHash).toBe(GENESIS_HASH);
    expect(log.list(TENANT_A)).toHaveLength(2);
    expect(log.verify(TENANT_B)).toEqual({ ok: true });
    expect(store.audit.list("nobody")).toEqual([]);
  });

  it("the store refuses a wrong tenant or an out-of-order seq", () => {
    const { store, events } = logWith(1);
    const first = events[0] as AuditEvent;
    expect(() => store.audit.append(TENANT_B, first)).toThrow(/tenant/);
    expect(() => store.audit.append(TENANT_A, first)).toThrow(/append-only/);
  });

  it("property: any single-field edit to any event is detected", () => {
    const { events } = logWith(5);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }),
        fc.constantFrom("actorId", "action", "before", "after", "at", "id", "tenantId"),
        fc.string({ minLength: 1 }),
        (index, field, text) => {
          const original = events[index] as AuditEvent;
          if (String(original[field as keyof AuditEvent]) === text) return true;
          const tampered = events.map((e, i) => (i === index ? { ...e, [field]: text } : e));
          return !verifyChain(tampered).ok;
        },
      ),
    );
  });

  it("property: removing any event is detected", () => {
    const { events } = logWith(5);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3 }), (index) => {
        return !verifyChain(events.filter((_, i) => i !== index)).ok;
      }),
    );
  });
});
