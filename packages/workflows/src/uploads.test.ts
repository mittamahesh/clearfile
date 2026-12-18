import { describe, expect, it } from "vitest";
import { processDocument } from "./process-document";
import { createDemoRuntime } from "./runtime";
import { addUploadedPdf, SCAN_MESSAGE, unreadableQueueId } from "./uploads";

const PAGES = [["Tax bill", "Total tax due: $1,234.00"]];
const base = { fileId: "file-123-maple", aiKind: "tax-bill", fileName: "bill.pdf" } as const;

describe("addUploadedPdf", () => {
  it("adds the document with its file name and chosen kind, and audits the upload", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("processor"), {
      ...base,
      pages: PAGES,
      scan: false,
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    const doc = rt.ctx.store.documents.get(rt.ctx.tenantId, id);
    expect(doc).toMatchObject({ kind: "other", fileId: "file-123-maple", pages: PAGES });
    expect(rt.ctx.ledger.docMeta[id]).toMatchObject({
      upload: { fileName: "bill.pdf", aiKind: "tax-bill" },
    });
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBeUndefined();
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).toContain("document.uploaded");
    expect(rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId(id))).toBeUndefined();
  });

  it("keeps no text for a scan, and hands it to a person", () => {
    const rt = createDemoRuntime({ env: {} });
    const added = addUploadedPdf(rt.ctx, rt.actAs("closer"), {
      ...base,
      pages: [["secret text"], []],
      scan: true,
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)?.pages).toEqual([[], []]);
    expect(rt.ctx.ledger.docMeta[id]?.needsPerson).toBe(SCAN_MESSAGE);
    const item = rt.ctx.store.queueItems.get(rt.ctx.tenantId, unreadableQueueId(id));
    expect(item?.reason).toBe(`bill.pdf: ${SCAN_MESSAGE}`);
    expect(rt.ctx.ledger.assignments[unreadableQueueId(id)]).toBeDefined();
  });

  it("refuses a client link and a file that does not exist", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(addUploadedPdf(rt.ctx, rt.users.client, { ...base, pages: PAGES, scan: false })).toEqual(
      {
        ok: false,
        reason: "A client cannot upload documents",
      },
    );
    expect(
      addUploadedPdf(rt.ctx, rt.actAs("processor"), {
        ...base,
        fileId: "nope",
        pages: PAGES,
        scan: false,
      }),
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
      scan: false,
    });
    if (!added.ok) throw new Error(added.reason);
    const empty = {
      complete: async () => ({ text: "{}", usage: { inputTokens: 0, outputTokens: 0 } }),
    };
    const read = await processDocument(rt.ctx, added.value.documentId, empty);
    expect(read.ok && read.value.aiKind).toBe("tax-bill");
  });
});
