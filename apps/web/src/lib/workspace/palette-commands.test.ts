import { createDemoRuntime } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCommands, searchCommands } from "../command-search";
import { playMorning } from "../runtime";
import { documentCommands, paletteCommands, peopleCommands } from "./nav-model";
import { enterDetailsNow } from "./new-file";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

const find = (query: string) =>
  searchCommands(buildCommands(paletteCommands(rt.ctx)), query).map((c) => [c.group, c.label]);

describe("people in the palette", () => {
  it("lists the team (never a client link) with their role, opening Settings", () => {
    const people = peopleCommands(rt.ctx);
    expect(people.map((p) => p.label)).toEqual(["Pat Processor", "Cleo Closer", "Max Manager"]);
    expect(people[1]).toMatchObject({
      group: "People",
      hint: "Team member · Closer",
      href: "/settings",
    });
    expect(people.some((p) => /client/i.test(p.label))).toBe(false);
  });

  it("leaves out a person who was removed but is still named in the audit trail", () => {
    const ids = rt.ctx.store.users.list(rt.ctx.tenantId).map((u) => [u.id, u.name]);
    const cleo = ids.find(([, name]) => name === "Cleo Closer")?.[0] ?? "";
    expect(peopleCommands(rt.ctx, new Set([cleo])).map((p) => p.label)).toEqual(["Cleo Closer"]);
    expect(peopleCommands(rt.ctx, new Set()).map((p) => p.label)).toEqual([]);
  });

  it("finds a person by name or by role", () => {
    expect(find("cleo")).toEqual([["People", "Cleo Closer"]]);
    expect(find("manager")).toContainEqual(["People", "Max Manager"]);
  });
});

describe("documents in the palette", () => {
  it("lists each document by the name a person sees, with its file, and opens it", () => {
    const payoff = documentCommands(rt.ctx).find((d) => d.id === "doc-doc-payoff-maple");
    expect(payoff).toEqual({
      id: "doc-doc-payoff-maple",
      group: "Documents",
      label: "Payoff letter",
      hint: "123 Maple St · Payoff letter",
      href: "/files/file-123-maple?doc=doc-payoff-maple#review",
      keywords: "payoff-letter",
    });
  });

  it("finds a document by its name or type, and an unread one opens the file's documents", () => {
    expect(find("payoff")).toContainEqual(["Documents", "Payoff letter"]);
    const unread = documentCommands(rt.ctx).find(
      (d) => rt.ctx.ledger.readings[d.id.slice(4)] === undefined,
    );
    expect(unread?.href).toMatch(/^\/files\/[\w-]+#docs$/);
  });

  it("keeps only the newest few hundred documents", () => {
    const fresh = createDemoRuntime({ env: {} });
    const pat = fresh.actAs("processor");
    const fileId = enterDetailsNow(fresh, pat, {
      address: "1 Many Docs Way",
      state: "TX",
      buyer: "A Buyer",
      seller: "A Seller",
      price: "",
      closingDate: "2027-03-01",
    }).fileId;
    for (let i = 0; i < 320; i += 1) {
      fresh.ctx.store.documents.put(fresh.ctx.tenantId, {
        id: `doc-bulk-${i}`,
        tenantId: fresh.ctx.tenantId,
        fileId: fileId ?? "",
        kind: "other",
        pages: [[`Bulk ${i}`]],
      });
    }
    const all = documentCommands(fresh.ctx);
    expect(all).toHaveLength(300);
    expect(all.at(-1)?.label).toBe("Bulk 319");
  });
});

describe("paletteCommands", () => {
  it("is every file, then the team, then the documents", () => {
    const groups = paletteCommands(rt.ctx).map((c) => c.group);
    expect(groups.indexOf("People")).toBeGreaterThan(groups.lastIndexOf("Files"));
    expect(groups.indexOf("Documents")).toBeGreaterThan(groups.lastIndexOf("People"));
  });
});
