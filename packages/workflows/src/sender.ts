import type { Deps } from "@clearfile/core";

export interface OutboundMessage {
  draftId: string;
  fileId: string;
  to: string;
  subject: string;
  body: string;
}

export interface SendReceipt {
  messageId: string;
  at: string;
}

/** The only door out. The app wires a real mail adapter here later; the demo uses the outbox. */
export interface Sender {
  send(message: OutboundMessage): Promise<SendReceipt>;
}

/** A pretend mail server: it keeps what it was given and sends nothing anywhere. */
export class OutboxSender implements Sender {
  readonly sent: OutboundMessage[] = [];
  constructor(private readonly deps: Deps) {}

  async send(message: OutboundMessage): Promise<SendReceipt> {
    this.sent.push({ ...message });
    return { messageId: `outbox-${this.sent.length}`, at: this.deps.now() };
  }
}
