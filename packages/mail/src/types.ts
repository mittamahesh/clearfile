/** One email, as the provider is asked to send it. One recipient, plain text only. */
export interface MailMessage {
  /** The verified sender, for example "Office <orders@example.test>". */
  from: string;
  /** One address. A display name is allowed; only the address is used. */
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  /**
   * Stored by the caller before the call and never reused for a different message. A provider that
   * supports it uses it so that asking twice cannot send twice.
   */
  idempotencyKey: string;
}

/**
 * What came of asking a provider to send. There are four answers and they are never mixed up:
 * - `accepted`: the provider took the message and gave it an id. Only this counts as sent.
 * - `rejected`: the provider said no. The message was not sent, and a person may try again.
 * - `refused`: this app's own rules said no, before anything left. Nothing was sent.
 * - `unknown`: the request may or may not have got through (a timeout, a 5xx, an answer we cannot
 *   read). It must never be sent again on its own: a person checks the provider first.
 */
export type MailResult =
  | { status: "accepted"; messageId: string }
  | { status: "rejected"; reason: string }
  | { status: "refused"; reason: string }
  | { status: "unknown"; reason: string };

/** The only door out for email. A provider never throws: every failure is a {@link MailResult}. */
export interface MailProvider {
  readonly name: string;
  send(message: MailMessage): Promise<MailResult>;
}
