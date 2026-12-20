import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "./memory-store";
import { TenantMismatchError } from "./store";
import { makeDocument, makeFile, makeUser, TENANT_A, TENANT_B } from "./testing";

describe("tenant isolation in the memory store", () => {
  it("tenant A cannot get or list tenant B's files", () => {
    const store = createMemoryStore();
    store.files.put(TENANT_B, makeFile({ id: "file-b", tenantId: TENANT_B }));
    store.files.put(TENANT_A, makeFile({ id: "file-a" }));
    expect(store.files.get(TENANT_A, "file-b")).toBeUndefined();
    expect(store.files.list(TENANT_A).map((f) => f.id)).toEqual(["file-a"]);
    expect(store.files.list(TENANT_B).map((f) => f.id)).toEqual(["file-b"]);
  });

  it("tenant A cannot modify tenant B's data, even with the same id", () => {
    const store = createMemoryStore();
    store.files.put(TENANT_B, makeFile({ id: "same", tenantId: TENANT_B, address: "B's address" }));
    store.files.put(TENANT_A, makeFile({ id: "same", address: "A's address" }));
    expect(store.files.get(TENANT_B, "same")?.address).toBe("B's address");
    expect(store.files.get(TENANT_A, "same")?.address).toBe("A's address");
  });

  it("deletes only the named item of the named tenant", () => {
    const store = createMemoryStore();
    store.files.put(TENANT_A, makeFile({ id: "same" }));
    store.files.put(TENANT_B, makeFile({ id: "same", tenantId: TENANT_B }));
    expect(store.files.delete(TENANT_B, "same")).toBe(true);
    expect(store.files.delete(TENANT_B, "same")).toBe(false);
    expect(store.files.delete(TENANT_A, "nope")).toBe(false);
    expect(store.files.delete("tenant-without-data", "same")).toBe(false);
    expect(store.files.list(TENANT_B)).toEqual([]);
    expect(store.files.get(TENANT_A, "same")?.id).toBe("same");
  });

  it("refuses a write of an item that belongs to a different tenant", () => {
    const store = createMemoryStore();
    const bFile = makeFile({ id: "file-b", tenantId: TENANT_B });
    expect(() => store.files.put(TENANT_A, bFile)).toThrow(TenantMismatchError);
    expect(store.files.list(TENANT_B)).toEqual([]);
    expect(store.files.list(TENANT_A)).toEqual([]);
  });

  it("covers every collection", () => {
    const store = createMemoryStore();
    store.users.put(TENANT_B, makeUser({ id: "u-b", tenantId: TENANT_B }));
    store.documents.put(TENANT_B, makeDocument({ id: "d-b", tenantId: TENANT_B }));
    for (const repo of [
      store.users,
      store.documents,
      store.requirements,
      store.queueItems,
      store.drafts,
      store.approvals,
    ]) {
      expect(repo.list(TENANT_A)).toEqual([]);
      expect(repo.get(TENANT_A, "u-b")).toBeUndefined();
      expect(repo.get(TENANT_A, "d-b")).toBeUndefined();
    }
    expect(store.users.get(TENANT_B, "u-b")?.tenantId).toBe(TENANT_B);
  });

  it("tenants are read only by their own id", () => {
    const store = createMemoryStore();
    store.tenants.put({ id: TENANT_A, name: "Acme Title" });
    store.tenants.put({ id: TENANT_B, name: "Birch Escrow" });
    expect(store.tenants.get(TENANT_A)?.name).toBe("Acme Title");
    expect(store.tenants.get("tenant-c")).toBeUndefined();
  });

  it("returns copies, so callers cannot change stored data", () => {
    const store = createMemoryStore();
    const file = makeFile();
    store.files.put(TENANT_A, file);
    file.address = "changed after put";
    const got = store.files.get(TENANT_A, file.id);
    expect(got?.address).toBe("123 Maple St, Springfield");
    (got as { address: string }).address = "changed after get";
    expect(store.files.get(TENANT_A, file.id)?.address).toBe("123 Maple St, Springfield");
    store.tenants.put({ id: TENANT_A, name: "Acme" });
    const t = store.tenants.get(TENANT_A) as { name: string };
    t.name = "x";
    expect(store.tenants.get(TENANT_A)?.name).toBe("Acme");
  });

  it("property: data written for one tenant never appears for another", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom("t1", "t2", "t3"), fc.string({ minLength: 1 })), {
          maxLength: 20,
        }),
        (writes) => {
          const store = createMemoryStore();
          for (const [tenantId, id] of writes) {
            store.files.put(tenantId, makeFile({ id, tenantId }));
          }
          return ["t1", "t2", "t3"].every((t) =>
            store.files.list(t).every((f) => f.tenantId === t),
          );
        },
      ),
    );
  });
});
