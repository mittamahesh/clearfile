import { getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture } from "./adapters";
import { syncFileFromContract } from "./contract-sync";
import { uploadDocument } from "./intake";
import { processDocument } from "./process-document";
import { createDemoRuntime } from "./runtime";

async function birch() {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  uploadDocument(
    rt.ctx,
    pat,
    "file-310-birch",
    attachmentFromFixture(getDocument("doc-contract-birch")),
  );
  await processDocument(rt.ctx, "doc-contract-birch", rt.transport);
  return rt;
}

const detailsEvents = (rt: Awaited<ReturnType<typeof birch>>) =>
  rt.ctx.audit.list(rt.ctx.tenantId).filter((e) => e.action === "file.details-from-contract");

describe("syncFileFromContract", () => {
  it("fills the file from the proven values, once, with the price kept in cents", async () => {
    const rt = await birch();
    expect(rt.ctx.ledger.facts["file-310-birch"]?.purchasePriceCents).toBe(41_500_000);
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-310-birch");
    expect(file?.address).toBe("310 Birch Ln");
    expect(file?.parties).toContainEqual({ role: "seller", name: "Greta Holloway" });
    expect(detailsEvents(rt)).toHaveLength(1);
    // Reading again changes nothing, so it adds nothing to the audit trail.
    syncFileFromContract(rt.ctx, "system", "file-310-birch");
    expect(detailsEvents(rt)).toHaveLength(1);
  });

  it("leaves the closing date alone while the contract names two dates", async () => {
    const rt = await birch();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, "file-310-birch");
    expect(file?.closingDate).toBe("2027-01-08");
    expect(
      rt.ctx.ledger.readings["doc-contract-birch"]?.fields.closing_date?.value.status,
    ).not.toBe("accepted");
  });

  it("does nothing to a file that has started, or has no contract read", async () => {
    const rt = createDemoRuntime({ env: {} });
    const before = rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple");
    syncFileFromContract(rt.ctx, "system", "file-123-maple");
    syncFileFromContract(rt.ctx, "system", "file-310-birch");
    syncFileFromContract(rt.ctx, "system", "nope");
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple")).toEqual(before);
    expect(detailsEvents(rt)).toHaveLength(0);
  });
});
