import { describe, expect, it } from "vitest";
import { openQueue, raiseItem, resolveQueueItem, syncQueue, today } from "./queue-sync";
import { createDemoRuntime } from "./runtime";

describe("the queue", () => {
  it("is built by core's buildQueue at seed time, most severe first", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    const queue = openQueue(ctx);
    expect(queue.length).toBeGreaterThan(10);
    expect(queue[0]).toMatchObject({ severity: "high", fileId: "file-123-maple" });
    expect(queue.at(-1)?.severity).toBe("low");
    expect(queue.every((q) => q.assigneeId !== null)).toBe(true);
  });

  it("raises an item once, assigns it to the owning role and tolerates a role with nobody", () => {
    const rt = createDemoRuntime({ env: {} });
    const input = {
      id: "queue:test",
      fileId: "file-9-cedar",
      reason: "Check this",
      severity: "high" as const,
      owner: "manager" as const,
      source: { type: "conflict" as const, id: "test" },
    };
    const before = rt.ctx.audit.list(rt.ctx.tenantId).length;
    raiseItem(rt.ctx, input);
    raiseItem(rt.ctx, { ...input, reason: "Check this again" });
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(before + 1);
    expect(rt.ctx.ledger.assignments["queue:test"]).toBe(rt.users.manager.id);
    expect(rt.ctx.store.queueItems.get(rt.ctx.tenantId, "queue:test")?.reason).toBe(
      "Check this again",
    );
    rt.ctx.store.users = { ...rt.ctx.store.users, list: () => [] };
    raiseItem(rt.ctx, { ...input, id: "queue:orphan" });
    expect(rt.ctx.ledger.assignments["queue:orphan"]).toBeUndefined();
  });

  it("closes an item for a person with a note, and that is audited", () => {
    const rt = createDemoRuntime({ env: {} });
    const first = openQueue(rt.ctx)[0];
    const done = resolveQueueItem(rt.ctx, rt.actAs("closer"), first?.id ?? "", " done ");
    expect(done).toEqual({ ok: true });
    expect(rt.ctx.ledger.resolvedQueue[first?.id ?? ""]).toMatchObject({
      by: "user-cleo",
      note: "done",
    });
    expect(openQueue(rt.ctx).some((q) => q.id === first?.id)).toBe(false);
    // Closing it again changes nothing.
    const events = rt.ctx.audit.list(rt.ctx.tenantId).length;
    resolveQueueItem(rt.ctx, rt.actAs("closer"), first?.id ?? "", "again");
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(events);
  });

  it("refuses a client link, an unknown item and a missing note", () => {
    const rt = createDemoRuntime({ env: {} });
    const id = openQueue(rt.ctx)[0]?.id ?? "";
    expect(resolveQueueItem(rt.ctx, rt.users.client, id, "x").ok).toBe(false);
    expect(resolveQueueItem(rt.ctx, rt.actAs("closer"), "queue:nope", "x").ok).toBe(false);
    expect(resolveQueueItem(rt.ctx, rt.actAs("closer"), id, "").ok).toBe(false);
  });

  it("closes derived items by itself when their cause goes away, and does not reopen closed ones", () => {
    const rt = createDemoRuntime({ env: {} });
    const id = "queue:file-123-maple:hoa-letter";
    expect(openQueue(rt.ctx).some((q) => q.id === id)).toBe(true);
    const req = rt.ctx.store.requirements.get(rt.ctx.tenantId, "file-123-maple:hoa-letter");
    if (req) rt.ctx.store.requirements.put(rt.ctx.tenantId, { ...req, status: "satisfied" });
    syncQueue(rt.ctx);
    expect(rt.ctx.ledger.resolvedQueue[id]).toMatchObject({ by: "system:clearfile" });
    if (req) rt.ctx.store.requirements.put(rt.ctx.tenantId, req);
    syncQueue(rt.ctx);
    expect(openQueue(rt.ctx).some((q) => q.id === id)).toBe(false);
  });

  it("reads today from the injected clock unless given a time", () => {
    const { ctx } = createDemoRuntime({ env: {} });
    expect(today(ctx)).toBe("2026-12-17");
    expect(today(ctx, "2027-01-02T01:00:00Z")).toBe("2027-01-02");
  });
});
