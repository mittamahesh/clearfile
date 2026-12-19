import {
  createPostgresSnapshotRepository,
  createWorkspaceSession,
  type OpenWorkspace,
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
  unreachable as databaseUnreachable,
  dbFor,
  type LiveDb,
  readyDb,
  resetDb,
} from "./live-db";
import { LIVE_NOT_READY_MESSAGE, LiveUnavailableError, readLiveSetup } from "./live-mode";
import { currentPeople } from "./live-people";

/**
 * One workspace session per server process (per function instance on Vercel), on the connection
 * pool in live-db.ts. Nothing in it is shared between requests except the last loaded snapshot,
 * which the session keeps by version. Held on globalThis so every route bundle sees the same one.
 */
const KEY = Symbol.for("clearfile.live-workspace");
type Host = {
  signature: string;
  session: WorkspaceSession<WorkflowContext>;
};
type Holder = { [KEY]?: Host };

type Env = Readonly<Record<string, string | undefined>>;

/** Errors that are about the saved data or a lost race, not about reaching the database. */
const isWorkspaceError = (error: unknown): boolean =>
  error instanceof WorkspaceConflictError ||
  error instanceof SnapshotFormatError ||
  error instanceof UnsupportedSchemaError;

/** A saved-data problem or a lost race is told as it is; anything else is "could not be reached". */
function unreachable(error: unknown): never {
  if (isWorkspaceError(error)) throw error;
  return databaseUnreachable(error);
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
  const repository = snapshotsOn(dbFor(env));
  const host: Host = {
    signature,
    session: createWorkspaceSession({
      repository,
      tenantId: LIVE_TENANT_ID,
      codec: liveCodec({ officeName: setup.officeName, people: setup.people }),
    }),
  };
  holder[KEY] = host;
  return host;
}

const snapshotsOn = (db: LiveDb): SnapshotRepository =>
  createPostgresSnapshotRepository(db.connection.query, {
    supportedSchemas: SUPPORTED_SNAPSHOT_SCHEMAS,
    currentSchema: SNAPSHOT_SCHEMA,
  });

/** The shared session, with the tables in place. Throws {@link LiveUnavailableError} if it cannot. */
async function liveSession(env: Env): Promise<WorkspaceSession<WorkflowContext>> {
  await readyDb(env);
  return hostFor(env).session;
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
  // Who may act is the sign-in directory as it is now, not the saved list (which keeps removed people).
  opened.workspace.presentPeople = await currentPeople(env);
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
    await snapshotsOn(dbFor(env)).ping();
    return "ok";
  } catch {
    return "unreachable";
  }
}

/** Drops the process's pool and session (tests, and a changed configuration). */
export async function resetLive(): Promise<void> {
  delete (globalThis as Holder)[KEY];
  await resetDb();
}
