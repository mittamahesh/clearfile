import { can, verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import {
  createLiveWorkspace,
  LIVE_TENANT_ID,
  type LivePerson,
  livePersonId,
  syncPeople,
} from "./live";
import { exportWorkspace, importWorkspace } from "./snapshot";

const PEOPLE: LivePerson[] = [
  { email: "pat@office.example.test", name: "Pat Example", role: "processor" },
  { email: "cleo@office.example.test", name: "Cleo Example", role: "closer" },
  { email: "max@office.example.test", name: "Max Example", role: "manager" },
];

describe("createLiveWorkspace", () => {
  const ctx = createLiveWorkspace({ officeName: "Example Title Office", people: PEOPLE });
  const t = ctx.tenantId;

  it("holds the tenant and its people and nothing else", () => {
    expect(t).toBe(LIVE_TENANT_ID);
    expect(ctx.store.tenants.get(t)).toEqual({ id: LIVE_TENANT_ID, name: "Example Title Office" });
    expect(ctx.store.users.list(t).map((u) => [u.name, u.role])).toEqual([
      ["Pat Example", "processor"],
      ["Cleo Example", "closer"],
      ["Max Example", "manager"],
    ]);
    for (const repo of [
      "files",
      "documents",
      "requirements",
      "queueItems",
      "drafts",
      "approvals",
    ] as const) {
      expect(ctx.store[repo].list(t)).toEqual([]);
    }
    expect(ctx.store.audit.list(t)).toEqual([]);
    expect(ctx.ledger.inbox).toEqual({});
    expect(ctx.ledger.readings).toEqual({});
    expect(ctx.ledger.facts).toEqual({});
    expect(ctx.ledger.trust).toEqual({
      bankBalanceCents: 0,
      bookBalanceCents: 0,
      outstandingItems: [],
      clientBalancesCents: {},
    });
  });

  it("carries none of the demo: no Maple, no Oak, no demo people", () => {
    const text = JSON.stringify(exportWorkspace(ctx));
    for (const demo of ["Maple", "Oak", "Cleo Closer", "Pat Processor", "file-123", "user-pat"]) {
      expect(text).not.toContain(demo);
    }
  });

  it("gives people the permissions of their role, as core decides them", () => {
    const [pat, cleo] = ctx.store.users.list(t);
    if (!pat || !cleo) throw new Error("people missing");
    expect(can(pat, "document:upload", { tenantId: t, fileId: "f" })).toBe(true);
    expect(can(cleo, "settlement:signoff", { tenantId: t, fileId: "f" })).toBe(true);
    expect(can(pat, "settlement:signoff", { tenantId: t, fileId: "f" })).toBe(false);
  });

  it("starts with an audit chain that verifies, and round trips", () => {
    expect(verifyChain(ctx.store.audit.list(t))).toEqual({ ok: true });
    const back = importWorkspace(JSON.parse(JSON.stringify(exportWorkspace(ctx))));
    expect(back.store.users.list(t)).toEqual(ctx.store.users.list(t));
  });

  it("works with nobody in the people list yet", () => {
    const empty = createLiveWorkspace({ officeName: "My office", people: [] });
    expect(empty.store.users.list(empty.tenantId)).toEqual([]);
  });
});

describe("livePersonId", () => {
  it("is the same for the same person however the email is written, and different for others", () => {
    expect(livePersonId("Pat@Office.Example.Test ")).toBe(livePersonId("pat@office.example.test"));
    expect(livePersonId("pat@office.example.test")).not.toBe(
      livePersonId("max@office.example.test"),
    );
    expect(livePersonId("pat@office.example.test")).toMatch(/^user-[0-9a-f]{16}$/);
  });
});

describe("syncPeople", () => {
  it("renames the office, updates a person in place, adds new people and removes nobody", () => {
    const ctx = createLiveWorkspace({ officeName: "Old name", people: PEOPLE });
    const t = ctx.tenantId;
    const [patBefore] = ctx.store.users.list(t);
    syncPeople(ctx, "New name", [
      { email: "PAT@office.example.test", name: "Pat Renamed", role: "manager" },
      { email: "new@office.example.test", name: "Nia New", role: "closer" },
    ]);
    expect(ctx.store.tenants.get(t)?.name).toBe("New name");
    const users = ctx.store.users.list(t);
    expect(users).toHaveLength(4);
    expect(users.find((u) => u.id === patBefore?.id)).toMatchObject({
      name: "Pat Renamed",
      role: "manager",
    });
    expect(users.find((u) => u.name === "Nia New")).toBeDefined();
    expect(users.find((u) => u.name === "Cleo Example")).toBeDefined();
  });

  it("leaves a client link user alone", () => {
    const ctx = createLiveWorkspace({ officeName: "Office", people: PEOPLE });
    ctx.store.users.put(ctx.tenantId, {
      id: "user-client-file-1",
      tenantId: ctx.tenantId,
      name: "Buyer (client link)",
      role: "client",
      fileId: "file-1",
    });
    syncPeople(ctx, "Office", PEOPLE);
    expect(ctx.store.users.get(ctx.tenantId, "user-client-file-1")?.role).toBe("client");
  });

  it("is idempotent: syncing twice leaves the same snapshot", () => {
    const ctx = createLiveWorkspace({ officeName: "Office", people: PEOPLE });
    const once = JSON.stringify(exportWorkspace(ctx));
    syncPeople(ctx, "Office", PEOPLE);
    expect(JSON.stringify(exportWorkspace(ctx))).toBe(once);
  });
});
