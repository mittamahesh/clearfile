import { can, STAGES, verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { openQueue } from "./queue-sync";
import { createDemoWorkspace } from "./seed";

describe("createDemoWorkspace", () => {
  const ws = createDemoWorkspace();
  const { ctx } = ws;

  it("is Maple Title with a processor, a closer, a manager and one client link", () => {
    expect(ctx.store.tenants.get(ctx.tenantId)?.name).toBe("Maple Title");
    expect(ctx.store.users.list(ctx.tenantId).map((u) => u.role)).toEqual([
      "processor",
      "closer",
      "manager",
      "client",
    ]);
    expect(ws.actAs("manager").name).toBe("Max Manager");
    expect(ws.users.client).toMatchObject({ role: "client", fileId: "file-123-maple" });
  });

  it("limits the client link to a read-only view of its own file", () => {
    const client = ws.users.client;
    const t = ctx.tenantId;
    expect(can(client, "status:read", { tenantId: t, fileId: "file-123-maple" })).toBe(true);
    expect(can(client, "status:read", { tenantId: t, fileId: "file-48-oak" })).toBe(false);
    expect(can(client, "draft:approve", { tenantId: t, fileId: "file-123-maple" })).toBe(false);
  });

  it("has five files in sensible stages, with a history that reaches the current stage", () => {
    const files = ctx.store.files.list(ctx.tenantId);
    expect(Object.fromEntries(files.map((f) => [f.id, f.stage]))).toEqual({
      "file-123-maple": "chasing",
      "file-48-oak": "settlement",
      "file-77-elm": "chasing",
      "file-310-birch": "intake",
      "file-9-cedar": "requirements",
    });
    for (const file of files) {
      expect(file.stageHistory.map((h) => h.to)).toEqual(
        STAGES.slice(0, STAGES.indexOf(file.stage) + 1),
      );
    }
  });

  it("builds checklists with buildChecklist, and Birch waits at intake with none", () => {
    const reqs = ctx.store.requirements.list(ctx.tenantId);
    expect(reqs.filter((r) => r.fileId === "file-310-birch")).toEqual([]);
    const maple = reqs.filter((r) => r.fileId === "file-123-maple");
    expect(maple.find((r) => r.code === "purchase-contract")?.status).toBe("satisfied");
    expect(maple.find((r) => r.code === "payoff-letter")).toMatchObject({
      status: "open",
      dueAt: "2026-12-15",
    });
    expect(maple.find((r) => r.code === "wire-instructions")?.status).toBe("satisfied");
    expect(
      reqs.filter((r) => r.fileId === "file-48-oak").some((r) => r.code === "payoff-letter"),
    ).toBe(false);
  });

  it("starts with an open queue, a verified Maple wire and one HOA request already sent", () => {
    expect(openQueue(ctx).length).toBeGreaterThan(10);
    expect(ctx.ledger.instructions["file-123-maple"]?.verified).toMatchObject({
      accountNumber: "****9082",
    });
    const hoa = ctx.ledger.chases["file-123-maple:hoa-letter"]?.[0];
    const draft = ctx.store.drafts.get(ctx.tenantId, hoa?.draftId ?? "");
    expect(draft).toMatchObject({ status: "sent" });
    expect(draft?.sentAt?.slice(0, 10)).toBe("2026-12-12");
  });

  it("keeps trust balanced: bank, books and client ledgers agree", () => {
    const t = ctx.ledger.trust;
    const clients = Object.values(t.clientBalancesCents).reduce((a, b) => a + b, 0);
    expect(t.bankBalanceCents + 500_000).toBe(t.bookBalanceCents);
    expect(clients).toBe(t.bookBalanceCents);
  });

  it("has an audit chain that verifies from the first event", () => {
    const events = ctx.audit.list(ctx.tenantId);
    expect(events.length).toBeGreaterThan(20);
    expect(verifyChain(events)).toEqual({ ok: true });
    expect((events[0]?.at ?? "") < (events.at(-1)?.at ?? "")).toBe(true);
  });

  it("is deterministic: two workspaces have the same audit chain, hash for hash", () => {
    const a = createDemoWorkspace().ctx.audit.list("tenant-maple-title");
    const b = createDemoWorkspace().ctx.audit.list("tenant-maple-title");
    expect(a.at(-1)?.hash).toBe(b.at(-1)?.hash);
    expect(a).toEqual(b);
  });

  it("never shares mutable data between two workspaces", () => {
    const one = createDemoWorkspace();
    const two = createDemoWorkspace();
    one.ctx.ledger.facts["file-48-oak"]?.credits.push({
      id: "c",
      label: "x",
      cents: 1,
      by: "u",
      at: "t",
    });
    expect(two.ctx.ledger.facts["file-48-oak"]?.credits).toEqual([]);
  });
});
