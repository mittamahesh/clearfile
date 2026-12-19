import { can, type Party, type User } from "@clearfile/core";
import { money } from "./format";
import { checkLender, checkPayoffAmount, type LenderInput } from "./payoff-checks";
import { instructionsFor, type WorkflowContext } from "./state";

/**
 * Where the payoff lender, the phone number kept for call-backs and the expected payoff amount come
 * from. In a live workspace nothing else adds them, so a closer or a manager types them in here.
 * Every entry is the person's own (there is no AI quote), and the audit trail says who entered it.
 * The payment instructions are in payoff-instructions.ts.
 */

/** Said to a person who may not enter payoff details. */
export const PAYOFF_ENTRY_REFUSAL = "Only a closer or a manager can enter payoff details.";

export type Problems = Partial<Record<string, string>>;
/** A refusal that can say which box was wrong. `problems` is empty when the whole entry is refused. */
export type EntryResult<T> =
  { ok: true; value: T } | { ok: false; reason: string; problems: Problems };

export const mayEnterPayoff = (ctx: WorkflowContext, user: User, fileId: string): boolean =>
  can(user, "payoff:enter", { tenantId: ctx.tenantId, fileId });

/** Why this person cannot enter payoff details on this file, or null when they can. */
export function whyNotPayoff(ctx: WorkflowContext, user: User, fileId: string): string | null {
  if (!mayEnterPayoff(ctx, user, fileId)) return PAYOFF_ENTRY_REFUSAL;
  if (ctx.store.files.get(ctx.tenantId, fileId) === undefined) return "File not found";
  return null;
}

export const entered = <T>(value: T): EntryResult<T> => ({ ok: true, value });

export const refused = (reason: string, problems: Problems = {}): EntryResult<never> => ({
  ok: false,
  reason,
  problems,
});

const lenderOf = (parties: readonly Party[]): Party | undefined =>
  parties.find((p) => p.role === "payoffLender");

const describeLender = (p: Party | undefined): string | null =>
  p === undefined ? null : `${p.name}${p.phone === undefined ? "" : `, phone ${p.phone}`}`;

/**
 * Adds the payoff lender, or changes it, with the phone number kept on file for call-backs. The
 * phone is the anchor of the money gate's call-back check, so it is always typed by a person, with
 * a note of where it came from. Other parties on the file are left exactly as they were.
 */
export function enterPayoffLender(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  input: LenderInput,
): EntryResult<{ name: string }> {
  const why = whyNotPayoff(ctx, user, fileId);
  if (why !== null) return refused(why);
  const checked = checkLender(input);
  if (!checked.ok) {
    return refused("Check the details marked below.", checked.problems);
  }
  const { name, phone, phoneSource } = checked.value;
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refused("File not found");
  const at = ctx.deps.now();
  const before = lenderOf(file.parties);
  const lender: Party = {
    role: "payoffLender",
    name,
    phone,
    phoneEnteredBy: user.id,
    phoneEnteredAt: at,
    phoneSource,
  };
  const index = file.parties.findIndex((p) => p.role === "payoffLender");
  const parties =
    index === -1
      ? [...file.parties, lender]
      : file.parties.map((p, i) => (i === index ? lender : p));
  ctx.store.files.put(ctx.tenantId, { ...file, parties });
  // The money screen reads this record for every file with a payoff lender, so it must exist.
  instructionsFor(ctx, fileId);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "payoff.lender-entered",
    subject: { type: "file", id: fileId },
    before: describeLender(before),
    after: `${describeLender(lender)}; number from ${phoneSource} (entered by ${user.name})`,
  });
  return entered({ name });
}

/**
 * The payoff amount the person expects, in whole cents. Empty means unknown and is kept as unknown,
 * never zero. The payoff letter, once it is read, is what the settlement pays; this is the figure
 * the letter is checked against.
 */
export function enterPayoffAmount(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  text: string,
): EntryResult<{ cents: number | null }> {
  const why = whyNotPayoff(ctx, user, fileId);
  if (why !== null) return refused(why);
  const checked = checkPayoffAmount(text);
  if (!checked.ok) return refused("Check the amount marked below.", checked.problems);
  const facts = ctx.ledger.facts[fileId];
  if (facts === undefined) return refused("File not found");
  const before = facts.payoffEstimateCents ?? null;
  facts.payoffEstimateCents = checked.value;
  facts.payoffEnteredBy = { userId: user.id, at: ctx.deps.now() };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "payoff.amount-entered",
    subject: { type: "file", id: fileId },
    before: money(before),
    after: `${money(checked.value)} (entered by ${user.name})`,
  });
  return entered({ cents: checked.value });
}
