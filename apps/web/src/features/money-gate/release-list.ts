import { buildSettlement, type DemoRuntime } from "@clearfile/workflows";
import type { ActingRole } from "../../lib/acting-user";
import { fileSlug } from "../../lib/file-resolve";
import { buildGateModel, type GateModel } from "./gate-model";
import { modelOf } from "./guards";

export type ReleaseRow = {
  fileId: string;
  slug: string;
  address: string;
  payee: string;
  amount: string;
  status: GateModel["status"];
  closing: string;
};

const ORDER: Record<GateModel["status"]["tone"], number> = {
  held: 0,
  review: 1,
  waiting: 2,
  clear: 3,
};

/**
 * Every file that pays off a loan has a release to check. The ones that need a person come
 * first, then those waiting on documents, then the ones that are clear.
 */
export function buildReleaseList(
  rt: Pick<DemoRuntime, "ctx" | "actAs">,
  role: ActingRole,
): ReleaseRow[] {
  const { ctx } = rt;
  const rows: ReleaseRow[] = [];
  for (const file of ctx.store.files.list(ctx.tenantId)) {
    if (!file.parties.some((p) => p.role === "payoffLender")) continue;
    const model = modelOf(buildGateModel(rt, file.id, role));
    const total = buildSettlement(ctx, file.id);
    rows.push({
      fileId: file.id,
      slug: fileSlug(file.address),
      address: file.address,
      payee: model.payment.payee,
      amount:
        total.ok && total.value.payoff.totalCents !== null
          ? total.value.payoff.display.total
          : "Not confirmed",
      status: model.status,
      closing: file.closingDate,
    });
  }
  return rows.sort(
    (a, b) => ORDER[a.status.tone] - ORDER[b.status.tone] || a.closing.localeCompare(b.closing),
  );
}

export type ReleaseCounts = { held: number; needsApproval: number; waiting: number; ready: number };

export function countReleases(rows: readonly ReleaseRow[]): ReleaseCounts {
  const n = (tone: GateModel["status"]["tone"]) =>
    rows.filter((r) => r.status.tone === tone).length;
  return { held: n("held"), needsApproval: n("review"), waiting: n("waiting"), ready: n("clear") };
}
