import { describe, expect, it } from "vitest";
import { processDocument, TYPE_MISMATCH_MESSAGE, TYPE_UNCHECKED_MESSAGE } from "./process-document";
import { createDemoRuntime } from "./runtime";
import { addUploadedPdf, holdForPerson, unreadableQueueId } from "./uploads";

const PAGES = [["Tax bill", "Total tax due: $1,234.00"]];
const base = { fileId: "file-123-maple", aiKind: "tax-bill", fileName: "bill.pdf" } as const;
const HOLD = "A person must read this one.";

describe("addUploadedPdf", () => {
  it("adds the document with its file name and chosen kind, and audits the upload", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), { ...base, pages: PAGES });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, id);
    expect(doc).toMatchObject({ kind: "other", fileId: "file-123-maple", pages: PAGES });
    expect(rt.ctx.ledger.docMeta[id]).toMatchObject({
      upload: { fileName: "bill.pdf", aiKind: "tax-bill" },
    });
    expect(rt.ctx.ledger.docMeta[id]?.upload?.scanPages).toBeUndefined();
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBeUndefined();
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).toContain("document.uploaded");
    expect(rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId(id))).toBeUndefined();
  });

  it("drops NUL characters from the text, which a saved workspace cannot hold", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), {
      ...base,
      pages: [["Tax\u0000 bill", "\u0000Total tax due: $1,234.00\u0000"], ["\u0000"]],
    });
    if (!added.ok) throw new Error(added.reason);
    const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, added.value.documentId);
    expect(doc?.pages).toEqual([["Tax bill", "Total tax due: $1,234.00"], [""]]);
    expect(JSON.stringify(doc)).not.toContain("\\u0000");
  });

  it("stores the three new kinds as themselves", () => {
    const rt = createDemoRuntime({ env: {} });
    for (const aiKind of [
      "lien-search-report",
      "municipal-search-response",
      "assessor-record",
    ] as const) {
      const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), {
        ...base,
        aiKind,
        pages: PAGES,
      });
      if (!added.ok) throw new Error(added.reason);
      expect(rt.ctx.store.documents.get(rt.ctx.tenantId, added.value.documentId)?.kind).toBe(
        aiKind,
      );
    }
  });

  it("remembers which pages a model transcribed from a picture", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), {
      ...base,
      pages: [["text"], ["transcribed"]],
      scanPages: [2],
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    expect(rt.ctx.ledger.docMeta[id]?.upload?.scanPages).toEqual([2]);
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)?.pages).toEqual([
      ["text"],
      ["transcribed"],
    ]);
  });

  it("keeps no text for a held PDF, and hands it to a person with the plain reason", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("closer"), {
      ...base,
      pages: [["secret text"], []],
      scanPages: [2],
      hold: HOLD,
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)?.pages).toEqual([[], []]);
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBe(HOLD);
    expect(rt.ctx.ledger.docMeta[id]?.upload?.scanPages).toBeUndefined();
    const item = rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId(id));
    expect(item?.reason).toBe(`bill.pdf: ${HOLD}`);
    expect(rt.ctx.ledger.assignments[unreadableQueueId(id)]).toBeDefined();
  });

  it("refuses a client link and a file that does not exist", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(addUploadedPdf(rt.ctx, rt.users.client, { ...base, pages: PAGES })).toEqual({
      ok: false,
      reason: "A client cannot upload documents",
    });
    expect(
      addUploadedPdf(rt.ctx, rt.actAs("processor"), { ...base, fileId: "nope", pages: PAGES }),
    ).toEqual({ ok: false, reason: "File not found" });
    expect(
      rt.ctx.store.documents.list(rt.ctx.tenantId).some((d) => d.id.startsWith("doc-upload-")),
    ).toBe(false);
  });

  it("is read with the kind the person chose, even when the text has no printed label", async () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), {
      ...base,
      pages: [["Some other layout", "nothing printed to tell the kind"]],
    });
    if (!added.ok) throw new Error(added.reason);
    const empty = {
      complete: async () => ({ text: "{}", usage: { inputTokens: 0, outputTokens: 0 } }),
    };
    const read = await processDocument(rt.ctx, added.value.documentId, empty);
    expect(read.ok && read.value.aiKind).toBe("tax-bill");
  });
});

describe("holdForPerson", () => {
  it("ignores a document it does not know", () => {
    const rt = createDemoRuntime({ env: {} });
    holdForPerson(rt.ctx, "nope", HOLD);
    expect(rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId("nope"))).toBeUndefined();
  });
});

describe("processDocument with the type check", () => {
  const answer = (text: string) => ({
    complete: async () => ({ text, usage: { inputTokens: 0, outputTokens: 0 } }),
  });
  const add = (rt: ReturnType<typeof createDemoRuntime>) => {
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), { ...base, pages: PAGES });
    if (!added.ok) throw new Error(added.reason);
    return added.value.documentId;
  };

  it("holds a document of another kind, reads nothing and keeps no text", async () => {
    const rt = createDemoRuntime({ env: {} });
    const id = add(rt);
    const read = await processDocument(
      rt.ctx,
      id,
      answer('{"kind":"payoff-letter","description":"payoff letter"}'),
      { checkKind: true },
    );
    expect(read).toEqual({ ok: false, reason: TYPE_MISMATCH_MESSAGE });
    expect(rt.ctx.ledger.readings[id]).toBeUndefined();
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBe(TYPE_MISMATCH_MESSAGE);
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)?.pages).toEqual([[]]);
    expect(rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId(id))).toBeDefined();
  });

  it("fails closed when the check itself fails", async () => {
    const rt = createDemoRuntime({ env: {} });
    const id = add(rt);
    const down = {
      complete: async () => {
        throw new Error("down");
      },
    };
    expect(await processDocument(rt.ctx, id, down, { checkKind: true })).toEqual({
      ok: false,
      reason: TYPE_UNCHECKED_MESSAGE,
    });
    expect(rt.ctx.ledger.readings[id]).toBeUndefined();
  });

  it("reads the document when the check agrees with the chosen kind", async () => {
    const rt = createDemoRuntime({ env: {} });
    const id = add(rt);
    const ok = answer('{"kind":"tax-bill","description":"tax bill"}');
    // The same stand-in answers the three reads too, with nothing a read can use: all unknown.
    const read = await processDocument(rt.ctx, id, ok, { checkKind: true });
    expect(read.ok).toBe(true);
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBeUndefined();
  });
});
