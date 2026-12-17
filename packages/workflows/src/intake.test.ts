import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture } from "./adapters";
import { startFile, uploadDocument } from "./intake";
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
