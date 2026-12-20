import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A scripted stand-in for the mail provider (Resend's `POST /emails`), for the live-workspace e2e
 * copy of the app. A test starts it in its own process, on 127.0.0.1 and a free port, and points the
 * app at it with MAIL_BASE_URL. It holds no key, delivers nothing and calls nobody: it only writes
 * down what it was asked and answers as it was told. Everything is made up.
 *
 * A test says what the next answers are with `script(...)`; with nothing scripted every request is
 * accepted with an id of its own. `calls` is what the app really asked, in order.
 */
export type FakeMailCall = {
  authorization: string | undefined;
  idempotencyKey: string | undefined;
  body: {
    from?: string;
    to?: string[];
    subject?: string;
    text?: string;
    reply_to?: string;
  };
};

export type FakeMailReply = {
  status: number;
  body?: unknown;
  /** Wait this long before answering (to let a test race another request). */
  delayMs?: number;
};

export type FakeMail = {
  /** For MAIL_BASE_URL. */
  url: string;
  calls: FakeMailCall[];
  /** The answers for the next requests, in order. After them, every request is accepted. */
  script(...replies: FakeMailReply[]): void;
  reset(): void;
  close(): Promise<void>;
};

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export async function startFakeMail(): Promise<FakeMail> {
  const calls: FakeMailCall[] = [];
  const queue: FakeMailReply[] = [];
  let counter = 0;
  const server: Server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/emails") {
      response.writeHead(404).end();
      return;
    }
    let body: FakeMailCall["body"] = {};
    try {
      body = JSON.parse(await readBody(request));
    } catch {
      // A body that is not JSON is recorded as empty.
    }
    const key = request.headers["idempotency-key"];
    calls.push({
      authorization: request.headers.authorization,
      idempotencyKey: Array.isArray(key) ? key[0] : key,
      body,
    });
    counter += 1;
    const next = queue.shift() ?? { status: 200, body: { id: `fake-mail-${counter}` } };
    if (next.delayMs) await new Promise((done) => setTimeout(done, next.delayMs));
    response.writeHead(next.status, { "content-type": "application/json" });
    response.end(JSON.stringify(next.body ?? {}));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    script: (...replies) => void queue.push(...replies),
    reset() {
      calls.length = 0;
      queue.length = 0;
    },
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}
