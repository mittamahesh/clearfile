import { lastFour, type PaymentInstructions, type User } from "@clearfile/core";
import { accountFingerprint } from "./account-fingerprint";
import { acceptedValue } from "./document-checks";
import { type CleanInstructions, checkInstructions, type InstructionsInput } from "./payoff-checks";
import { type EntryResult, entered, refused, whyNotPayoff } from "./payoff-details";
import { openQueue, raiseItem, resolveItem } from "./queue-sync";
import {
  type Fingerprinted,
  type InstructionDetails,
  type InstructionsState,
  instructionsFor,
  readingOf,
  type WorkflowContext,
} from "./state";

/**
 * Payment instructions for a payoff, typed in by a person or accepted by a person from what the AI
 * read in a wire document. Either way they arrive as the *requested* instructions and wait for a
 * phone check: nothing here verifies anything (that is `verifyNewInstructions`, after a call-back).
 *
 * Only the last four digits of the account number are ever kept, with a keyed fingerprint of the
 * whole number (account-fingerprint.ts). The full number is checked for its shape and then dropped,
 * so it is never saved, logged, shown or put in an address. An account that ends in the same four
 * digits as the verified one is still a change, because its fingerprint differs.
 */

type Instructions = PaymentInstructions & Fingerprinted;

/** Said to a person when this server has no secret to make account fingerprints with. */
export const NO_FINGERPRINT_KEY_MESSAGE =
  "Payment instructions cannot be entered because this server has no secret to protect account numbers with.";

/** Queue items for changed instructions are closed by `verifyNewInstructions` through this prefix. */
const CHANGED_ITEM_PREFIX = "queue:instructions-changed:";

/**
 * Whether `next` is the same payee, routing and account as the `verified` ones. When both have a
 * fingerprint of the whole account, the fingerprints decide. When only the older side has none
 * (older or demo data), the last four digits are all there is to compare. When the verified side has
 * a fingerprint and the new side does not (a document that shows only the last four), it cannot be
 * shown to be the same account, so it counts as different.
 */
const same = (verified: Instructions, next: Instructions): boolean => {
  if (
    verified.payeeName.trim().toLowerCase() !== next.payeeName.trim().toLowerCase() ||
    verified.routingNumber !== next.routingNumber
  ) {
    return false;
  }
  if (verified.fingerprint === undefined) {
    return next.fingerprint === undefined || verified.accountNumber === next.accountNumber;
  }
  return verified.fingerprint === next.fingerprint;
};

const describe = (i: PaymentInstructions): string =>
  `${i.payeeName}, routing ending ${lastFour(i.routingNumber)}, account ending ${lastFour(i.accountNumber)}`;

/** What the file's state says about the payment instructions after a person entered them. */
export type InstructionsOutcome = "needs-verifying" | "change-held" | "matches-verified";

/**
 * Makes `next` the requested instructions. If nothing was ever verified, or the instructions differ
 * from the verified ones, the change is marked pending from now on, so the money gate holds the
 * release until a person calls a number on file *after* this moment. Entering the very same
 * instructions as the verified ones puts things back and closes the open "changed" item.
 */
function applyInstructions(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  next: Instructions,
  details: InstructionDetails,
  auditAction: string,
  verb: string,
): InstructionsOutcome {
  const state: InstructionsState = instructionsFor(ctx, fileId);
  const before = state.requested === null ? null : describe(state.requested);
  const verified = state.verified;
  const wasPending = state.changePending;
  const matches = verified !== null && same(verified, next);
  state.requested = next;
  state.details = details;
  let outcome: InstructionsOutcome = "matches-verified";
  if (matches) {
    state.changePending = false;
    // Nothing is waiting any more, so the time of the withdrawn change must not hold the release.
    state.changedAt = null;
    for (const item of openQueue(ctx)) {
      if (item.fileId === fileId && item.id.startsWith(CHANGED_ITEM_PREFIX)) {
        resolveItem(ctx, item.id, user.id, "Back to the verified instructions");
      }
    }
  } else {
    outcome = verified === null ? "needs-verifying" : "change-held";
    state.changePending = true;
    // A new time on every change: a call made before this moment can never verify it.
    state.changedAt = ctx.deps.now();
    if (verified !== null && !wasPending) {
      raiseItem(ctx, {
        id: `${CHANGED_ITEM_PREFIX}typed-${ctx.deps.newId()}`,
        fileId,
        reason:
          "Payment instructions were changed after they were verified. Payment is held until a person calls the number on file.",
        severity: "high",
        owner: "closer",
        source: { type: "conflict", id: `instructions:typed-${fileId}` },
      });
    }
  }
  const status = {
    "needs-verifying": "waiting for a phone check",
    "change-held": "a change from the verified account, held until a phone check",
    "matches-verified": "the same as the verified instructions",
  }[outcome];
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: auditAction,
    subject: { type: "file", id: fileId },
    before,
    after: `${verb} ${describe(next)}; ${status} (by ${user.name})`,
  });
  return outcome;
}

/** A person types the payment instructions in. They are pending until verified by phone. */
export function enterPaymentInstructions(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  input: InstructionsInput,
  key: Buffer | null,
): EntryResult<{ outcome: InstructionsOutcome }> {
  const why = whyNotPayoff(ctx, user, fileId);
  if (why !== null) return refused(why);
  // Without a key the account cannot be told apart from another that ends the same: fail closed.
  if (key === null) return refused(NO_FINGERPRINT_KEY_MESSAGE);
  const checked = checkInstructions(input);
  if (!checked.ok) return refused("Check the details marked below.", checked.problems);
  const clean: CleanInstructions = checked.value;
  const next: Instructions = {
    payeeName: clean.beneficiary,
    routingNumber: clean.routing,
    accountNumber: `****${clean.accountLastFour}`,
    fingerprint: accountFingerprint(key, clean.routing, input.account),
  };
  const outcome = applyInstructions(
    ctx,
    user,
    fileId,
    next,
    {
      source: "typed",
      bankName: clean.bankName,
      phoneOnInstructions: clean.phone,
      enteredBy: user.id,
      enteredAt: ctx.deps.now(),
      documentId: null,
    },
    "payoff.instructions-entered",
    "Typed in:",
  );
  return entered({ outcome });
}

/** The instructions the AI read in the newest wire document, when every part was proven. */
export type ReadInstructions = {
  documentId: string;
  instructions: PaymentInstructions;
  bankName: string | null;
};

export function readInstructionsOf(ctx: WorkflowContext, fileId: string): ReadInstructions | null {
  const reading = readingOf(ctx, fileId, "wire-instructions");
  if (reading === undefined) return null;
  const payee = acceptedValue(reading, "beneficiary_name");
  const routing = acceptedValue(reading, "routing_number");
  const last4 = acceptedValue(reading, "account_last_four");
  // A missing or doubtful part is never filled in. A person types the instructions instead.
  if (payee === null || routing === null || last4 === null) return null;
  return {
    documentId: reading.documentId,
    instructions: { payeeName: payee, routingNumber: routing, accountNumber: `****${last4}` },
    bankName: acceptedValue(reading, "bank_name"),
  };
}

/**
 * A person has looked at what the AI read in a wire document (every value with its quote and page)
 * and accepts it. It is then the requested instructions, pending a phone check, like typed ones.
 */
export function acceptReadInstructions(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
): EntryResult<{ outcome: InstructionsOutcome }> {
  const why = whyNotPayoff(ctx, user, fileId);
  if (why !== null) return refused(why);
  const read = readInstructionsOf(ctx, fileId);
  if (read === null) {
    return refused(
      "No wire document has instructions we could read with confidence. Type them in instead.",
    );
  }
  const outcome = applyInstructions(
    ctx,
    user,
    fileId,
    read.instructions,
    {
      source: "wire-document",
      bankName: read.bankName,
      phoneOnInstructions: null,
      enteredBy: user.id,
      enteredAt: ctx.deps.now(),
      documentId: read.documentId,
    },
    "payoff.instructions-accepted",
    "Read from the wire document and accepted:",
  );
  return entered({ outcome });
}
