import { practiceModelForState, type TitleFile } from "@clearfile/core";
import { startFile, syncQueue, uploadDocument, type WorkflowContext } from "@clearfile/workflows";

/**
 * One synthetic file with a contract on it, opened the way the demo seed does it, so a live
 * workspace under test has something real to work on. The queue is synced, so the document
 * waiting to be read is in it.
 */
export function openExampleFile(ctx: WorkflowContext, fileId: string, address: string): void {
  const actor = ctx.store.users.list(ctx.tenantId)[0];
  if (actor === undefined) throw new Error("no people");
  const file: TitleFile = {
    id: fileId,
    tenantId: ctx.tenantId,
    address,
    type: "purchase",
    state: "TX",
    statePracticeModel: practiceModelForState("TX"),
    stage: "intake",
    parties: [
      { role: "buyer", name: "A. Buyer" },
      { role: "seller", name: "S. Seller" },
    ],
    closingDate: "2027-02-12",
    stageHistory: [{ from: null, to: "intake", at: ctx.deps.now(), actorId: actor.id }],
  };
  ctx.store.files.put(ctx.tenantId, file);
  ctx.ledger.facts[fileId] = {
    loanNumber: null,
    orderNumber: `ORD-${fileId}`,
    lenderName: null,
    payoffEstimateCents: null,
    loanPrincipalCents: null,
    rateThousandthsPercent: null,
    closingDayOwner: "seller",
    taxYear: 2026,
    feeLines: [],
    cdReceivedOn: null,
    credits: [],
    settlementSignoff: null,
  };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "file.opened",
    subject: { type: "file", id: fileId },
    before: null,
    after: `${address}, closing ${file.closingDate}`,
  });
  startFile(ctx, actor, fileId);
  uploadDocument(ctx, actor, fileId, {
    id: `doc-contract-${fileId}`,
    kind: "purchase-contract",
    pages: [["Residential Purchase Contract (fictional)", "Buyer: A. Buyer"]],
  });
  syncQueue(ctx);
}
