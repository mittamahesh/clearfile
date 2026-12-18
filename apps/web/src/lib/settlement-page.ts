import { STAGES } from "@clearfile/core";
import { buildSettlement, type DemoRuntime } from "@clearfile/workflows";
import { fileSlug, resolveFileId } from "./file-resolve";
import { buildSettlementModel, type SettlementModel } from "./settlement-view";

export type SettlementPageResult =
  | { found: false }
  | { found: true; refused: string }
  | { found: true; refused: null; model: SettlementModel };

/** Everything the settlement screen shows for one file, read from the shared workspace. */
export function loadSettlementPage(rt: DemoRuntime, param: string): SettlementPageResult {
  const { ctx } = rt;
  const fileId = resolveFileId(ctx, param);
  const file = fileId === null ? undefined : ctx.store.files.get(ctx.tenantId, fileId);
  if (fileId === null || file === undefined) return { found: false };
  const view = buildSettlement(ctx, fileId);
  if (!view.ok) return { found: true, refused: view.reason };
  const names = (role: string) => file.parties.filter((p) => p.role === role).map((p) => p.name);
  const model = buildSettlementModel(
    view.value,
    {
      id: fileId,
      slug: fileSlug(file.address),
      stageIndex: Math.max(0, STAGES.indexOf(file.stage)),
      buyers: names("buyer"),
      sellers: names("seller"),
      lender: ctx.ledger.facts[fileId]?.lenderName ?? null,
      signerName:
        ctx.store.users.list(ctx.tenantId).find((u) => u.id === view.value.signedOff?.userId)
          ?.name ?? null,
    },
    {
      bankStatementCents: ctx.ledger.trust.bankBalanceCents,
      outstanding: ctx.ledger.trust.outstandingItems,
    },
  );
  return { found: true, refused: null, model };
}
