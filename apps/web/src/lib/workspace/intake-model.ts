import { checklistSize, type TitleFile } from "@clearfile/core";
import { isRequiredContractField, type WorkflowContext } from "@clearfile/workflows";
import { documentsOf } from "./documents";
import { buildReviewModel, type ReviewModel } from "./review-model";

export type IntakeModel = {
  file: { id: string; address: string; closesOn: string; stage: TitleFile["stage"] };
  review: ReviewModel;
  requirementsCount: number;
  /** Required fields still waiting for a person's choice. The file cannot start until they are settled. */
  unresolved: string[];
  /** Why nothing (or not everything) was read, in plain words, or null when the reads ran. */
  notice: string | null;
};

/** Files that have not started: the checklist is not built yet. */
export function intakeFiles(ctx: WorkflowContext): TitleFile[] {
  return ctx.store.files.list(ctx.tenantId).filter((file) => file.stage === "intake");
}

/** The contract read on a file that is waiting to start, or null when there is none yet. */
export function intakeModel(ctx: WorkflowContext, fileId: string): IntakeModel | null {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined || file.stage !== "intake") return null;
  const contract = documentsOf(ctx, fileId).find(
    (doc) => doc.kind === "purchase-contract" && ctx.ledger.readings[doc.id] !== undefined,
  );
  if (contract === undefined) return null;
  const review = buildReviewModel(ctx, contract.id);
  if (review === null) return null;
  return {
    file: { id: file.id, address: file.address, closesOn: file.closingDate, stage: file.stage },
    review,
    requirementsCount: checklistSize(file),
    unresolved: review.fields
      .filter((f) => f.status !== "accepted" && isRequiredContractField(f.key))
      .map((f) => f.label),
    notice: ctx.ledger.docMeta[contract.id]?.needsPerson ?? null,
  };
}
