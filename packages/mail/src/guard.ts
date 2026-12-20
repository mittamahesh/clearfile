import { parseRecipient, type RecipientPolicy } from "./recipient";
import type { MailProvider, MailResult } from "./types";

/**
 * Wraps a provider so that every message it is given is checked against the recipient policy first,
 * and only the one bare address is passed on. The app builds its provider only through this, so the
 * test-mode allowlist cannot be skipped by any caller: a recipient outside it never reaches the
 * provider at all.
 */
export function withRecipientPolicy(inner: MailProvider, policy: RecipientPolicy): MailProvider {
  return {
    name: inner.name,
    async send(message): Promise<MailResult> {
      const checked = policy.check(message.to);
      if (!checked.ok) return { status: "refused", reason: checked.reason };
      // Re-read the address ourselves: what is sent to is the one bare address that was checked.
      const parsed = parseRecipient(checked.address);
      if (parsed === null) return { status: "refused", reason: "Not an address we can send to." };
      return inner.send({ ...message, to: parsed.address });
    },
  };
}
