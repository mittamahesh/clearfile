import { deriveFingerprintKey } from "@clearfile/workflows";
import { MIN_SECRET_LENGTH } from "../auth/config";

/**
 * The key bank account fingerprints are made with: derived from SESSION_SECRET by the workflows
 * package under a fixed label, so the secret itself is never used for two jobs. It is made on each
 * use, held nowhere, and never logged or returned. With no usable secret there is no key (null), and
 * payment instructions cannot be entered: it fails closed instead of keeping weaker data.
 */
export function accountFingerprintKey(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Buffer | null {
  const secret = env.SESSION_SECRET ?? "";
  return secret.length < MIN_SECRET_LENGTH ? null : deriveFingerprintKey(secret);
}
