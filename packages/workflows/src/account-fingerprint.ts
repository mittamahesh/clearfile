import { createHmac } from "node:crypto";
import type { InstructionsState } from "./state";

/**
 * A keyed fingerprint of a whole bank account, so that two accounts that happen to end in the same
 * four digits can be told apart without keeping the account number.
 *
 * It is HMAC-SHA256 over `routing|account`, with a key the server derives from its own secret. The
 * key is never saved, logged or sent anywhere, so a copy of the saved office cannot be used to
 * guess account numbers offline. The full number is never kept: only this fingerprint and the last
 * four digits are.
 */

/** Fixed label the key is derived with, so the secret itself is never used to sign two things. */
const KEY_LABEL = "clearfile/account-fingerprint/v1";

/** Turns the server's secret into the key the fingerprints are made with. */
export function deriveFingerprintKey(secret: string): Buffer {
  if (secret === "") throw new Error("A fingerprint key needs a secret");
  return createHmac("sha256", secret).update(KEY_LABEL).digest();
}

/** Spaces and dashes a person typed are not part of the number. */
const digitsOnly = (value: string): string => value.replace(/\D/g, "");

/** The fingerprint of an account at a bank, as 64 hex characters. */
export function accountFingerprint(key: Buffer, routing: string, account: string): string {
  return createHmac("sha256", key)
    .update(`${digitsOnly(routing)}|${digitsOnly(account)}`)
    .digest("hex");
}

/** Said to a person when instructions came from a document that only shows the last four digits. */
export const PARTIAL_INSTRUCTIONS_MESSAGE =
  "Only the last four digits of the account are known from the document. Type the full account number to verify it.";

/**
 * The reason these instructions cannot be verified yet, or null. They are partial when a document
 * only gave the last four digits: that cannot tell one account from another that ends the same, so
 * a person has to type the full number first. Older and demo files, which never had a fingerprint,
 * are not partial.
 */
export function partialInstructionsProblem(state: InstructionsState | undefined): string | null {
  const requested = state?.requested;
  if (state === undefined || requested === null || requested === undefined) return null;
  if (requested.fingerprint !== undefined) return null;
  const fromDocument = state.details?.source === "wire-document";
  return fromDocument || state.verified?.fingerprint !== undefined
    ? PARTIAL_INSTRUCTIONS_MESSAGE
    : null;
}
