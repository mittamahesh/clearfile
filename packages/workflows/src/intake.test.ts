import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture } from "./adapters";
import { startFile, unsettledContractFields, uploadDocument } from "./intake";
import { processDocument } from "./process-document";
import { resolveField } from "./review";
import { createDemoRuntime } from "./runtime";

describe("startFile", () => {
  it("builds the checklist, moves the file to requirements and audits it", () => {
    const rt = createDemoRuntime({ env: {} });
    const built = startFile(rt.ctx, rt.actAs("processor"), "file-310-birch");
    expect(built.ok && built.value.length).toBeGreaterThan(4);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, "file-310-birch")?.stage).toBe("requirements");
    const actions = rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action);
    expect(actions).toContain("checklist.built");
    expect(actions).toContain("file.stage-changed");
  });

  it("refuses an unknown file, a checklist that already exists, and a client link", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(startFile(rt.ctx, rt.actAs("processor"), "nope")).toEqual({
      ok: false,
      reason: "File not found",
    });
    expect(startFile(rt.ctx, rt.actAs("processor"), "file-123-maple")).toEqual({
      ok: false,
      reason: "The checklist is already built",
    });
    expect(startFile(rt.ctx, rt.users.client, "file-310-birch").ok).toBe(false);
  });
});

describe("startFile with a contract that is not settled", () => {
  async function birchWithContract() {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const contract = attachmentFromFixture(getDocument("doc-contract-birch"));
    uploadDocument(rt.ctx, pat, "file-310-birch", contract);
    await processDocument(rt.ctx, "doc-contract-birch", rt.transport);
    return { rt, pat };
  }

  it("refuses while the closing date is still unknown, and changes nothing", async () => {
    const { rt, pat } = await birchWithContract();
    expect(unsettledContractFields(rt.ctx, "file-310-birch")).toEqual(["Closing date"]);
    const refused = startFile(rt.ctx, pat, "file-310-birch");
    expect(refused).toEqual({
      ok: false,
      reason: "Settle these contract fields first: Closing date",
    });
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-310-birch");
    expect(file?.stage).toBe("intake");
    expect(rt.ctx.store.requirements.list(rt.ctx.tenantId)).not.toContainEqual(
      expect.objectContaining({ fileId: "file-310-birch" }),
    );
  });

  it("starts once a person has chosen the closing date", async () => {
    const { rt, pat } = await birchWithContract();
    resolveField(rt.ctx, pat, "doc-contract-birch", "closing_date", "2027-01-08");
    expect(unsettledContractFields(rt.ctx, "file-310-birch")).toEqual([]);
    expect(startFile(rt.ctx, pat, "file-310-birch").ok).toBe(true);
  });

  it("names a field by its key when the document kind does not list it", () => {
    const rt = createDemoRuntime({ env: {} });
    rt.ctx.ledger.readings.odd = {
      documentId: "odd",
      fileId: "file-310-birch",
      aiKind: "purchase-contract",
      readAt: "2026-01-01T00:00:00.000Z",
      reads: [],
      fields: {
        mystery: {
          ai: {
            field: "mystery",
            value: null,
            quote: null,
            page: null,
            status: "unknown",
            candidates: [],
            reason: "not read",
          },
          value: { value: null, quote: "", page: 1, status: "unknown" },
        },
      },
    };
    expect(unsettledContractFields(rt.ctx, "file-310-birch")).toEqual(["mystery"]);
  });
});

describe("uploadDocument", () => {
  const fees = attachmentFromFixture(getDocument("doc-fees-oak"));

  it("adds a document to a file and records when it arrived", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(uploadDocument(rt.ctx, rt.actAs("processor"), "file-48-oak", fees)).toEqual({
      ok: true,
      value: "doc-fees-oak",
    });
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, "doc-fees-oak")?.kind).toBe("other");
    expect(rt.ctx.ledger.docMeta["doc-fees-oak"]).toMatchObject({ emailId: null });
  });

  it("refuses a client link, an unknown file and a document that is already there", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(uploadDocument(rt.ctx, rt.users.client, "file-123-maple", fees).ok).toBe(false);
    expect(uploadDocument(rt.ctx, rt.actAs("processor"), "nope", fees)).toEqual({
      ok: false,
      reason: "File not found",
    });
    uploadDocument(rt.ctx, rt.actAs("processor"), "file-48-oak", fees);
    expect(uploadDocument(rt.ctx, rt.actAs("processor"), "file-48-oak", fees)).toEqual({
      ok: false,
      reason: "That document is already on the file",
    });
  });
});
