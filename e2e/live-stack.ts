import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { hashPassword } from "../apps/web/src/lib/auth/password.ts";
import { AUTH_PASSWORD, AUTH_PEOPLE } from "./auth-fixtures";
import { SerialQueue, type SerialSocketServer, serialSocketServer } from "./pglite-server.ts";

/**
 * A live workspace of its own, started and stopped by a test: a throwaway Postgres (pglite behind a
 * local socket, the same engine as e2e/test-database.ts) and a built copy of the app on a free
 * port. It exists so a test can start from an empty office, stop the database in the middle, or
 * restart the server, none of which a shared server allows. Everything is made up, listens on
 * 127.0.0.1 only, and the child gets a small, explicit environment: nothing is inherited from the
 * machine, so no real key or address can reach it. AI stays in recorded mode.
 */

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "../apps/web");
const NEXT = resolve(WEB, "node_modules/next/dist/bin/next");

export type StackOptions = {
  /** Extra environment for the app (for example OFFICE_TIMEZONE). */
  env?: Record<string, string>;
  /** Keep the data of an earlier stack: pass the one it was made from. */
  database?: StackDatabase;
};

/** A throwaway Postgres on a free local port. It can be stopped and started again with its data. */
export class StackDatabase {
  readonly port: number;
  private server: SerialSocketServer["server"] | null = null;
  private readonly queue: SerialQueue;
  private readonly db: PGlite;
  private constructor(db: PGlite, port: number) {
    this.db = db;
    this.port = port;
    this.queue = new SerialQueue(db);
  }

  static async create(): Promise<StackDatabase> {
    const database = new StackDatabase(await PGlite.create(), await freePort());
    await database.start();
    return database;
  }

  get url(): string {
    return `postgres://postgres:postgres@127.0.0.1:${this.port}/postgres`;
  }

  /**
   * One query straight on the data, for a test to look at what was saved (or to set the scene). It
   * waits its turn behind a connection's run of messages (see e2e/pglite-server.ts), so it can never
   * break into a query the app is part-way through.
   */
  async query<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return (await this.queue.exclusive(() => this.db.query<T>(sql, params))).rows;
  }

  async start(): Promise<void> {
    if (this.server !== null) return;
    const { server } = serialSocketServer({ db: this.db, port: this.port, queue: this.queue });
    this.server = server;
    await server.start();
  }

  /** Stops answering, as a database that went down. The data stays, for {@link start}. */
  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    await server?.stop();
  }

  async close(): Promise<void> {
    await this.stop();
    await this.db.close();
  }
}

export type LiveStack = {
  url: string;
  port: number;
  database: StackDatabase;
  /** The secret that signs sessions, so a test can make a cookie of its own. */
  sessionSecret: string;
  /** The secret that signs client links. */
  linkSecret: string;
  /** The output the app has written so far (to explain a failed start). */
  log(): string;
  /** Stops the app and starts it again on the same database and port. */
  restart(): Promise<void>;
  stopApp(): Promise<void>;
  /** Stops the app and the database. Safe to call twice. */
  close(options?: { keepDatabase?: boolean }): Promise<void>;
};

export async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => resolvePort(port));
    });
  });
}

async function waitFor(url: string, child: () => ChildProcess | null, log: () => string) {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (child()?.exitCode != null) throw new Error(`the app exited early:\n${log()}`);
    try {
      const response = await fetch(url);
      if (response.status < 500 || response.status === 503) return;
    } catch {
      // not listening yet
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error(`the app did not start:\n${log()}`);
}

/** The people who can sign in: the three made-up ones, who share the made-up password. */
async function users(): Promise<string> {
  const hash = await hashPassword(AUTH_PASSWORD, { N: 16384, r: 8, p: 1 });
  return JSON.stringify(AUTH_PEOPLE.map((person) => ({ ...person, hash })));
}

export async function startLiveStack(options: StackOptions = {}): Promise<LiveStack> {
  const database = options.database ?? (await StackDatabase.create());
  const port = await freePort();
  const sessionSecret = randomBytes(48).toString("base64");
  const linkSecret = randomBytes(32).toString("base64url");
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    NODE_ENV: "production",
    WORKSPACE_MODE: "live",
    AUTH_MODE: "password",
    SESSION_SECRET: sessionSecret,
    CLEARFILE_LINK_SECRET: linkSecret,
    CLEARFILE_USERS: await users(),
    DATABASE_URL: database.url,
    OFFICE_NAME: "Example Title Office",
    NEXT_TELEMETRY_DISABLED: "1",
    ...options.env,
  };

  let child: ChildProcess | null = null;
  let output = "";
  const log = () => output.slice(-4000);

  const launch = async () => {
    output = "";
    child = spawn(process.execPath, [NEXT, "start", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: WEB,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      output += String(chunk);
    });
    await waitFor(`http://127.0.0.1:${port}/login`, () => child, log);
  };
  const stopApp = async () => {
    const running = child as ChildProcess | null;
    child = null;
    if (running === null || running.exitCode !== null) return;
    await new Promise<void>((done) => {
      running.once("exit", () => done());
      running.kill("SIGTERM");
      setTimeout(() => running.kill("SIGKILL"), 5000).unref();
    });
  };

  await launch();
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    database,
    sessionSecret,
    linkSecret,
    log,
    stopApp,
    async restart() {
      await stopApp();
      await launch();
    },
    async close(closing = {}) {
      await stopApp();
      if (closing.keepDatabase !== true) await database.close();
    },
  };
}
