import type { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * A throwaway Postgres for the e2e checks: pglite behind a local socket, made safe for more than
 * one connection at a time.
 *
 * pglite is one database session. Its socket server lets several connections share it by running
 * one protocol *message* at a time, in the order they arrive. That is not enough: a client sends a
 * query as a short run of messages (Parse, Bind, Describe, Execute, Sync) and the "unnamed"
 * prepared statement made by Parse is a single slot in the one shared session. Another connection's
 * message that lands between two of them, a plain query or its own Parse, replaces or drops that
 * slot, and the first client's Bind fails with "unnamed prepared statement does not exist". It
 * shows up when a message is big enough to arrive in several pieces (a saved workspace), while the
 * app and a test helper both talk to the same database.
 *
 * {@link SerialQueue} fixes that at the source: once a connection starts a run of messages (or a
 * transaction), nothing from another connection, and no in-process query, runs until that run ends
 * with Sync (or the transaction ends). Real Postgres gives every connection its own session, so
 * none of this is needed there; it only makes the stand-in behave like one.
 */

/** Frontend messages that continue a run and need the next one to follow: Parse, Bind, Close, Describe, Execute, Flush. */
const MID_RUN = new Set([0x50, 0x42, 0x43, 0x44, 0x45, 0x48]);
/** Stands for work that is not on a socket: a test asking the database directly. */
const IN_PROCESS = 0;

type Job = {
  from: number;
  /** The first byte of the protocol message (its type), or 0 for in-process work. */
  type: number;
  run: () => Promise<number>;
  settle: { resolve: (bytes: number) => void; reject: (error: unknown) => void };
};

/** Takes the place of the socket server's own queue (same four methods the handlers call). */
export class SerialQueue {
  private jobs: Job[] = [];
  private busy = false;
  /** The connection that is part-way through a run of messages or a transaction. */
  private owner: number | null = null;
  /** Connections that have gone: one that left part-way through a run must never be waited for. */
  private readonly gone = new Set<number>();

  private readonly db: PGlite;

  constructor(db: PGlite) {
    this.db = db;
  }

  enqueue(from: number, message: Uint8Array, onData: (data: Uint8Array) => void): Promise<number> {
    return this.add(from, message[0] ?? 0, async () => {
      let bytes = 0;
      await this.db.runExclusive(() =>
        this.db.execProtocolRawStream(message, {
          onRawData: (data) => {
            bytes += data.length;
            onData(data);
          },
        }),
      );
      return bytes;
    });
  }

  /** Runs `work` on the database without a socket connection's run of messages in the middle of it. */
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    let value: T | undefined;
    await this.add(IN_PROCESS, 0, async () => {
      value = await work();
      return 0;
    });
    return value as T;
  }

  getQueueLength(): number {
    return this.jobs.length;
  }

  clearQueueForHandler(from: number): void {
    this.gone.add(from);
    const dropped = this.jobs.filter((job) => job.from === from);
    this.jobs = this.jobs.filter((job) => job.from !== from);
    for (const job of dropped) job.settle.reject(new Error("Handler disconnected"));
    if (this.owner === from) this.owner = null;
    void this.drain();
  }

  async clearTransactionIfNeeded(from: number): Promise<void> {
    if (this.owner === from && this.db.isInTransaction()) await this.db.exec("ROLLBACK");
    if (this.owner === from) this.owner = null;
    await this.drain();
  }

  private add(from: number, type: number, run: () => Promise<number>): Promise<number> {
    return new Promise((resolve, reject) => {
      this.jobs.push({ from, type, run, settle: { resolve, reject } });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        // Part-way through a run, only that connection goes on. Nobody else is let in until it ends.
        const at =
          this.owner === null
            ? 0
            : this.jobs.findIndex((candidate) => candidate.from === this.owner);
        const job = at < 0 ? undefined : this.jobs.splice(at, 1)[0];
        if (job === undefined) return;
        try {
          job.settle.resolve(await job.run());
          const inRun = MID_RUN.has(job.type) || this.db.isInTransaction();
          this.owner =
            inRun && job.from !== IN_PROCESS && !this.gone.has(job.from) ? job.from : null;
        } catch (error) {
          this.owner = null;
          job.settle.reject(error);
        }
      }
    } finally {
      this.busy = false;
    }
  }
}

export type SerialSocketServer = { server: PGLiteSocketServer; queue: SerialQueue };

/** A pglite socket server whose connections cannot break into each other's runs of messages. */
export function serialSocketServer(options: {
  db: PGlite;
  port: number;
  maxConnections?: number;
  /** Use this queue (to keep one across a stop and start, and for in-process queries). */
  queue?: SerialQueue;
}): SerialSocketServer {
  const server = new PGLiteSocketServer({
    db: options.db,
    port: options.port,
    host: "127.0.0.1",
    maxConnections: options.maxConnections ?? 4,
  });
  const queue = options.queue ?? new SerialQueue(options.db);
  // The server builds its own queue and hands it to each connection as it opens, so swap it before
  // the first one does. If a newer pglite-socket moved that, fail loudly rather than go unprotected.
  const slot = server as unknown as { queryQueue?: unknown };
  if (slot.queryQueue === undefined) {
    throw new Error(
      "pglite-socket no longer has a queryQueue to replace; update e2e/pglite-server.ts",
    );
  }
  slot.queryQueue = queue;
  return { server, queue };
}
