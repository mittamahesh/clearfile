import {
  connectPg,
  createPostgresSnapshotRepository,
  createWorkspaceSession,
  type OpenWorkspace,
  type PgConnection,
  type SnapshotRepository,
  UnsupportedSchemaError,
  WorkspaceConflictError,
  type WorkspaceSession,
} from "@clearfile/db";
import {
  createLiveRuntime,
  type DemoRuntime,
  LIVE_TENANT_ID,
  liveCodec,
  SNAPSHOT_SCHEMA,
  SnapshotFormatError,
  SUPPORTED_SNAPSHOT_SCHEMAS,
  type WorkflowContext,
} from "@clearfile/workflows";
import {
  DATABASE_UNREACHABLE_MESSAGE,
  LIVE_NOT_READY_MESSAGE,
  LiveUnavailableError,
  readLiveSetup,
} from "./live-mode";

/**
 * One connection pool and one workspace session per server process (per function instance on
 * Vercel). Nothing in them is shared between requests except the last loaded snapshot, which the
 * session keeps by version. Held on globalThis so every route bundle sees the same one.
 */
const KEY = Symbol.for("clearfile.live-workspace");
type Host = {
  signature: string;
  connection: PgConnection;
  repository: SnapshotRepository;
  session: WorkspaceSession<WorkflowContext>;
  ready: Promise<void> | null;
};
type Holder = { [KEY]?: Host };

type Env = Readonly<Record<string, string | undefined>>;

/** Errors that are about the saved data or a lost race, not about reaching the database. */
const isWorkspaceError = (error: unknown): boolean =>
  error instanceof WorkspaceConflictError ||
  error instanceof SnapshotFormatError ||
  error instanceof UnsupportedSchemaError;

/**
 * Turns anything that went wrong reaching the database into one plain error. The driver's own text
 * can carry an address, so it is dropped, never chained and never logged.
 */
function unreachable(error: unknown): never {
  if (isWorkspaceError(error) || error instanceof LiveUnavailableError) throw error;
  throw new LiveUnavailableError(DATABASE_UNREACHABLE_MESSAGE);
}

function hostFor(env: Env): Host {
  const setup = readLiveSetup(env);
  if (setup.mode !== "live") {
    throw new LiveUnavailableError(
      setup.mode === "unavailable" ? setup.message : LIVE_NOT_READY_MESSAGE,
    );
  }
  const signature = JSON.stringify([setup.connectionString, setup.officeName, setup.people]);
  const holder = globalThis as Holder;
  const current = holder[KEY];
  if (current?.signature === signature) return current;
  void current?.connection.close().catch(() => {});
  const connection = connectPg(setup.connectionString);
  const repository = createPostgresSnapshotRepository(connection.query, {
    supportedSchemas: SUPPORTED_SNAPSHOT_SCHEMAS,
    currentSchema: SNAPSHOT_SCHEMA,
  });
  const host: Host = {
    signature,
    connection,
    repository,
    session: createWorkspaceSession({
      repository,
      tenantId: LIVE_TENANT_ID,
      codec: liveCodec({ officeName: setup.officeName, people: setup.people }),
    }),
    ready: null,
  };
  holder[KEY] = host;
  return host;
}

/** Creates the table once per process. A failed try is forgotten, so the next request tries again. */
async function ready(host: Host): Promise<void> {
  host.ready ??= host.repository.ensureSchema();
  try {
    await host.ready;
  } catch (error) {
    host.ready = null;
    throw error;
  }
}

/** The shared session, with the table in place. Throws {@link LiveUnavailableError} if it cannot. */
async function liveSession(env: Env): Promise<WorkspaceSession<WorkflowContext>> {
  const host = hostFor(env);
  try {
    await ready(host);
  } catch (error) {
    unreachable(error);
  }
  return host.session;
}

export interface OpenLive {
  rt: DemoRuntime;
  /** Saves what this copy changed, once. Throws WorkspaceConflictError if someone saved first. */
  commit(): Promise<boolean>;
}

/** A fresh copy of the saved office, as the runtime the screens and commands expect. */
export async function openLive(env: Env = process.env): Promise<OpenLive> {
  const session = await liveSession(env);
  let opened: OpenWorkspace<WorkflowContext>;
  try {
    opened = await session.open();
  } catch (error) {
    return unreachable(error);
  }
  return {
    rt: createLiveRuntime(opened.workspace, { env: { ...env } }),
    async commit() {
      try {
        return await opened.commit();
      } catch (error) {
        return unreachable(error);
      }
    },
  };
}

/**
 * Whether the database answers, for the health check: one cheap query, and a word, never the
 * address or the driver's error text.
 */
export async function databaseStatus(
  env: Env = process.env,
): Promise<"ok" | "unreachable" | "not-configured"> {
  if (readLiveSetup(env).mode !== "live") return "not-configured";
  try {
    await hostFor(env).repository.ping();
    return "ok";
  } catch {
    return "unreachable";
  }
}

/** Drops the process's pool and session (tests, and a changed configuration). */
export async function resetLive(): Promise<void> {
  const holder = globalThis as Holder;
  const current = holder[KEY];
  delete holder[KEY];
  await current?.connection.close().catch(() => {});
}
