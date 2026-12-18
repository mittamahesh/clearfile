import { can, ok, type Result, refuse, type User } from "@clearfile/core";
import { buildSettlement } from "./settlement";
import type { WorkflowContext } from "./state";

/** True once a closer or manager has signed off this file's settlement. */
export function isSettlementSignedOff(ctx: WorkflowContext, fileId: string): boolean {
  const signoff = ctx.ledger.facts[fileId]?.settlementSignoff;
  return signoff !== undefined && signoff !== null;
}

/**
 * A closer or manager signs off the settlement. It refuses while anything is still in the way
 * (an unknown number, a fee over its limit, an open review item), and it only records the
 * decision: the file's "signed off" fact is what lets core move the file to the money gate.
 * Nothing is sent and no money moves.
 */
export function signOffSettlement(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
): Result<{ userId: string; at: string }> {
  const view = buildSettlement(ctx, fileId);
  const facts = ctx.ledger.facts[fileId];
  if (!view.ok || facts === undefined) return refuse("File not found");
  if (!can(user, "settlement:signoff", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot sign off a settlement`);
  }
  if (facts.settlementSignoff !== null) return refuse("The settlement is already signed off");
  const [first, ...rest] = view.value.signOffBlockers;
  if (first !== undefined) {
    const more = rest.length === 0 ? "" : ` (and ${rest.length} more)`;
    return refuse(`The settlement cannot be signed off yet: ${first}${more}`);
  }
  const signoff = { userId: user.id, at: ctx.deps.now() };
  facts.settlementSignoff = signoff;
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "settlement.signed-off",
    subject: { type: "file", id: fileId },
    before: "open",
    after: `signed off by ${user.name}`,
  });
  return ok(signoff);
}
