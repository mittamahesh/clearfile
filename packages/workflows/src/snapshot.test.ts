import {
  createContext,
  createMemoryStore,
  GENESIS_HASH,
  testDeps,
  verifyChain,
} from "@clearfile/core";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fixtureMail } from "./adapters";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { createDemoRuntime } from "./runtime";
import { DEMO_NOW } from "./seed-data";
import {
  exportWorkspace,
  importWorkspace,
  SNAPSHOT_SCHEMA,
  SnapshotFormatError,
  type WorkspaceSnapshot,
} from "./snapshot";
import { createLedger, type WorkflowContext } from "./state";

/** The snapshot as plain JSON, loose enough for a test to tamper with. */
type SnapshotJson = {
  files: Array<Record<string, unknown>>;
  audit: Array<Record<string, unknown>>;
  ledger: unknown;
  [key: string]: unknown;
};

/** What the database does to a snapshot: it is stored as JSON text and read back. */
const throughJson = (snapshot: WorkspaceSnapshot): unknown => JSON.parse(JSON.stringify(snapshot));

/** The demo workspace after some real work: mail sorted, a payoff read, a money request held. */
async function workedOnDemo() {
  const rt = createDemoRuntime({ env: {} });
  for (const id of ["email-maple-payoff", "email-maple-wire-change", "email-ambiguous-payoffs"]) {
    await processInbound(rt.ctx, fixtureMail(id), rt.transport);
  }
  await processDocument(rt.ctx, "doc-payoff-maple", rt.transport);
  return rt;
}

function everything(ctx: WorkflowContext) {
  const t = ctx.tenantId;
  const s = ctx.store;
  return {
    tenant: s.tenants.get(t),
    users: s.users.list(t),
    files: s.files.list(t),
    documents: s.documents.list(t),
    requirements: s.requirements.list(t),
    queueItems: s.queueItems.list(t),
    drafts: s.drafts.list(t),
    approvals: s.approvals.list(t),
    audit: s.audit.list(t),
    ledger: ctx.ledger,
  };
}

describe("exportWorkspace and importWorkspace", () => {
  it("round trips the seeded demo workspace exactly, and its audit chain still verifies", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    const snapshot = exportWorkspace(ctx);
    const back = importWorkspace(throughJson(snapshot), testDeps(DEMO_NOW, "later"));
    expect(everything(back)).toStrictEqual(everything(ctx));
    expect(JSON.stringify(back.ledger)).toBe(JSON.stringify(ctx.ledger));
    expect(back.tenantId).toBe(ctx.tenantId);
    expect(verifyChain(back.store.audit.list(back.tenantId))).toEqual({ ok: true });
    expect(back.audit.verify(back.tenantId)).toEqual({ ok: true });
    expect(exportWorkspace(back)).toEqual(snapshot);
  });

  it("round trips a workspace with real readings, held mail and chased follow-ups", async () => {
    const { ctx } = await workedOnDemo();
    expect(Object.keys(ctx.ledger.readings).length).toBeGreaterThan(0);
    expect(Object.keys(ctx.ledger.inbox).length).toBeGreaterThan(1);
    const back = importWorkspace(throughJson(exportWorkspace(ctx)));
    // The ledger's key order is meaningful, so it is compared as text. Records are compared by value.
    expect(JSON.stringify(back.ledger)).toBe(JSON.stringify(ctx.ledger));
    expect(everything(back)).toEqual(everything(ctx));
    expect(back.audit.verify(back.tenantId)).toEqual({ ok: true });
  });

  it("keeps mail records exactly, and reads a workspace saved before mail existed as having none", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    ctx.ledger.mail["draft-x"] = {
      draftId: "draft-x",
      state: "sending",
      contentHash: "abc",
      approvedBy: "user-cleo",
      to: "Ari <ari@agent.example.test>",
      attempts: 1,
      idempotencyKey: "clearfile-draft-x-abc-1",
      at: DEMO_NOW,
    };
    const back = importWorkspace(throughJson(exportWorkspace(ctx)));
    expect(back.ledger.mail).toEqual(ctx.ledger.mail);

    const old = throughJson(exportWorkspace(createDemoRuntime({ env: {} }).ctx)) as SnapshotJson;
    const entries = (old.ledger as { $entries: Array<[string, unknown]> }).$entries;
    old.ledger = { $entries: entries.filter(([key]) => key !== "mail") };
    expect(importWorkspace(old).ledger.mail).toEqual({});
  });

  it("keeps working after the round trip: new events chain on and verify", async () => {
    const { ctx } = await workedOnDemo();
    const back = importWorkspace(throughJson(exportWorkspace(ctx)), testDeps(DEMO_NOW, "after"));
    back.audit.record({
      tenantId: back.tenantId,
      actorId: "user-pat",
      action: "test.after-restart",
      subject: { type: "tenant", id: back.tenantId },
      before: null,
      after: "still chains",
    });
    expect(back.audit.verify(back.tenantId)).toEqual({ ok: true });
    expect(back.store.audit.list(back.tenantId)).toHaveLength(
      ctx.store.audit.list(ctx.tenantId).length + 1,
    );
  });

  it("exports copies: changing the live workspace afterwards never changes the snapshot", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    const snapshot = exportWorkspace(ctx);
    const before = JSON.stringify(snapshot);
    ctx.ledger.trust.bankBalanceCents += 5;
    ctx.ledger.contacts["file-123-maple"] = {};
    const file = ctx.store.files.list(ctx.tenantId)[0];
    if (file) ctx.store.files.put(ctx.tenantId, { ...file, address: "changed" });
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it("imports copies: changing the imported workspace never changes the snapshot", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    const snapshot = throughJson(exportWorkspace(ctx));
    const before = JSON.stringify(snapshot);
    const back = importWorkspace(snapshot);
    back.ledger.trust.bankBalanceCents += 5;
    back.ledger.flags.extra = {
      id: "x",
      fileId: "f",
      documentId: "d",
      code: "c",
      severity: "low",
      owner: "processor",
      reason: "r",
    };
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it("round trips an empty workspace", () => {
    const store = createMemoryStore();
    store.tenants.put({ id: "office", name: "My office" });
    const ctx: WorkflowContext = {
      ...createContext(store, testDeps()),
      tenantId: "office",
      ledger: createLedger(),
    };
    const snapshot = exportWorkspace(ctx);
    expect(snapshot.auditHead).toBe(GENESIS_HASH);
    const back = importWorkspace(throughJson(snapshot));
    expect(everything(back)).toStrictEqual(everything(ctx));
  });

  it("refuses to export a workspace with no tenant", () => {
    const ctx: WorkflowContext = {
      ...createContext(createMemoryStore(), testDeps()),
      tenantId: "nobody",
      ledger: createLedger(),
    };
    expect(() => exportWorkspace(ctx)).toThrow("no tenant");
  });

  it("round trips any chain of audit events, whatever the text in them", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            action: fc.string({ minLength: 1, maxLength: 20 }),
            before: fc.option(fc.string({ maxLength: 40 }), { nil: null }),
            after: fc.option(fc.string({ maxLength: 40 }), { nil: null }),
            cents: fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
          }),
          { maxLength: 12 },
        ),
        (events) => {
          const store = createMemoryStore();
          store.tenants.put({ id: "office", name: "My office" });
          const ctx: WorkflowContext = {
            ...createContext(store, testDeps()),
            tenantId: "office",
            ledger: createLedger(),
          };
          for (const e of events) {
            ctx.audit.record({
              tenantId: "office",
              actorId: "user-a",
              action: e.action,
              subject: { type: "file", id: "f" },
              before: e.before,
              after: e.after,
            });
            ctx.ledger.trust.bankBalanceCents = e.cents;
          }
          const back = importWorkspace(throughJson(exportWorkspace(ctx)));
          expect(back.audit.verify("office")).toEqual({ ok: true });
          expect(back.store.audit.list("office")).toStrictEqual(ctx.store.audit.list("office"));
          expect(back.ledger.trust.bankBalanceCents).toBe(ctx.ledger.trust.bankBalanceCents);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe("importWorkspace fails closed", () => {
  const good = async () => throughJson(exportWorkspace((await workedOnDemo()).ctx)) as SnapshotJson;

  it.each([
    [{ ...{}, schema: 2 }, "format 2"],
    [{}, "format undefined"],
    [{ schema: "1" }, "format 1"],
  ])("refuses an unknown schema: %j", async (snapshot, text) => {
    const attempt = () => importWorkspace(snapshot);
    expect(attempt).toThrow(SnapshotFormatError);
    expect(attempt).toThrow(text);
    expect(() => importWorkspace(null)).toThrow("format undefined");
  });

  it("names the kind of failure", async () => {
    const next = { ...(await good()), schema: SNAPSHOT_SCHEMA + 1 };
    try {
      importWorkspace(next);
    } catch (error) {
      expect((error as SnapshotFormatError).kind).toBe("schema");
    }
    expect.assertions(1);
  });

  it("refuses a record that does not match its contract", async () => {
    const data = await good();
    Object.assign(data.files[0] ?? {}, { stage: "not-a-stage" });
    expect(() => importWorkspace(data)).toThrow("damaged and cannot be read");
  });

  it("refuses a record that belongs to another tenant", async () => {
    const data = await good();
    Object.assign(data.files[0] ?? {}, { tenantId: "someone-else" });
    expect(() => importWorkspace(data)).toThrow("mixes up its records");
  });

  it("refuses an audit event that was edited", async () => {
    const data = await good();
    Object.assign(data.audit[2] ?? {}, { after: "tampered" });
    expect(() => importWorkspace(data)).toThrow("event was edited");
  });

  it("refuses an audit trail with an event removed from the middle", async () => {
    const data = await good();
    data.audit.splice(3, 1);
    expect(() => importWorkspace(data)).toThrow(SnapshotFormatError);
  });

  it("refuses an audit trail with events cut off the end", async () => {
    const data = await good();
    data.audit.pop();
    expect(() => importWorkspace(data)).toThrow("events missing from the end");
  });

  it("refuses a damaged ledger", async () => {
    const data = await good();
    data.ledger = { notALedger: true };
    expect(() => importWorkspace(data)).toThrow("damaged ledger");
    data.ledger = "text";
    expect(() => importWorkspace(data)).toThrow("damaged ledger");
  });
});
