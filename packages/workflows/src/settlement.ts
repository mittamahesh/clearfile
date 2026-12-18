import { can, ok, type Result, refuse, type User } from "@clearfile/core";
import { money } from "./format";
import { conflictsFor } from "./queue-sync";
import { flagQueueId } from "./requirements";
import { clockSection, feesSection, trustSection } from "./settlement-checks";
import { hoaSection, payoffSection, taxSection } from "./settlement-sections";
import type { SettlementView } from "./settlement-types";
import { readingOf, type WorkflowContext } from "./state";

function blockers(
  ctx: WorkflowContext,
  view: Omit<SettlementView, "signOffBlockers" | "canSignOff" | "signedOff">,
  purchase: boolean,
): string[] {
  const out: string[] = [];
  const open = Object.values(ctx.ledger.flags).filter(
    (f) => f.fileId === view.fileId && ctx.ledger.resolvedQueue[flagQueueId(f)] === undefined,
  );
  for (const flag of open) out.push(`Needs review: ${flag.reason}`);
  const conflicts = conflictsFor(ctx, view.fileId).length;
  if (conflicts > 0) out.push(`${conflicts} value(s) the AI could not settle need a person.`);
  if (view.payoff.status === "unknown") out.push(`Payoff not confirmed: ${view.payoff.reason}`);
  if (purchase && view.propertyTax.status === "unknown")
    out.push(`Property tax: ${view.propertyTax.reason}`);
  if (purchase && view.hoa.status === "unknown") out.push(`HOA: ${view.hoa.reason}`);
  if (view.fees.status === "unknown") out.push(`Fees: ${view.fees.reason}`);
  if (view.fees.cureOutstandingCents > 0) {
    out.push(
      `Recording fees ${view.fees.display.tenFinal} are ${view.fees.display.tenOver} over the 10% limit of ${view.fees.display.tenLimit}: add a ${view.fees.display.cureOutstanding} credit.`,
    );
  }
  if (view.clock.status !== "ready") out.push(`Three-day clock: ${view.clock.reason}`);
  if (view.trust.status !== "ready") out.push(`Trust account: ${view.trust.reason}`);
  return out;
}

/**
 * The reconciliation view for one file, from the rules package: payoff with per diem to closing,
 * tax and HOA prorations, fee lines against tolerance, the three-day Closing Disclosure clock and
 * the trust account. Anything a document has not supplied stays "unknown" and blocks sign-off.
 */
export function buildSettlement(ctx: WorkflowContext, fileId: string): Result<SettlementView> {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  const facts = ctx.ledger.facts[fileId];
  const base = {
    fileId,
    address: file.address,
    closingDate: file.closingDate,
    payoff: payoffSection(file, facts, readingOf(ctx, fileId, "payoff-letter")),
    propertyTax: taxSection(file, facts, readingOf(ctx, fileId, "tax-bill")),
    hoa: hoaSection(file, facts, readingOf(ctx, fileId, "hoa-statement")),
    fees: feesSection(facts, readingOf(ctx, fileId, "recording-fees")),
    clock: clockSection(file, facts),
    trust: trustSection(ctx, fileId),
  };
  const signOffBlockers = blockers(ctx, base, file.type === "purchase");
  return ok({
    ...base,
    signOffBlockers,
    canSignOff: signOffBlockers.length === 0,
    signedOff: facts?.settlementSignoff ?? null,
  });
}

/**
 * Adds the lender credit that cures a fee over its tolerance limit. The credit only lowers a
 * charge, so the Closing Disclosure date and the three-day clock stay exactly as they were.
 */
export function addCureCredit(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
): Result<SettlementView> {
  if (!can(user, "file:advance", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot add credits`);
  }
  const before = buildSettlement(ctx, fileId);
  const facts = ctx.ledger.facts[fileId];
  if (!before.ok || facts === undefined) return refuse("File not found");
  const owed = before.value.fees.cureOutstandingCents;
  if (owed <= 0) return refuse("No tolerance credit is owed");
  const credit = {
    id: ctx.deps.newId(),
    label: "Credit for fees over tolerance",
    cents: owed,
    by: user.id,
    at: ctx.deps.now(),
  };
  facts.credits.push(credit);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "settlement.cure-credit-added",
    subject: { type: "file", id: fileId },
    before: `cure owed ${money(owed)}`,
    after: `credit ${money(owed)}; Closing Disclosure date unchanged`,
  });
  return buildSettlement(ctx, fileId);
}
