import {
  connectPg,
  createPostgresUserRepository,
  ensureSchema,
  type PgConnection,
  type UserRepository,
} from "@clearfile/db";
import {
  DATABASE_UNREACHABLE_MESSAGE,
  LIVE_NOT_READY_MESSAGE,
  LiveUnavailableError,
  readLiveSetup,
} from "./live-mode";

/**
 * The one connection pool of a live workspace, and the people added in the app that live beside
 * the saved office. It is kept light on purpose (no workflows, no AI) because the proxy uses it to
 * check a signed-in person on every request. Held on globalThis, like the workspace itself, so
 * every route bundle sees the same one.
 */
const KEY = Symbol.for("clearfile.live-db");
export type LiveDb = {
  signature: string;
  connection: PgConnection;
  users: UserRepository;
  ready: Promise<void> | null;
};
type Holder = { [KEY]?: LiveDb };
type Env = Readonly<Record<string, string | undefined>>;

/**
 * Turns anything that went wrong reaching the database into one plain error. The driver's own text
 * can carry an address, so it is dropped, never chained and never logged.
 */
export function unreachable(error: unknown): never {
  if (error instanceof LiveUnavailableError) throw error;
  throw new LiveUnavailableError(DATABASE_UNREACHABLE_MESSAGE);
}

/** The pool for this environment (made once; replaced when the address changes). */
export function dbFor(env: Env): LiveDb {
  const setup = readLiveSetup(env);
  if (setup.mode !== "live") {
    throw new LiveUnavailableError(
      setup.mode === "unavailable" ? setup.message : LIVE_NOT_READY_MESSAGE,
    );
  }
  const holder = globalThis as Holder;
  const current = holder[KEY];
  if (current?.signature === setup.connectionString) return current;
  void current?.connection.close().catch(() => {});
  const connection = connectPg(setup.connectionString);
  const db: LiveDb = {
    signature: setup.connectionString,
    connection,
    users: createPostgresUserRepository(connection.query),
    ready: null,
  };
  holder[KEY] = db;
  return db;
}

/** The pool with its tables in place. A failed try is forgotten, so the next request tries again. */
export async function readyDb(env: Env): Promise<LiveDb> {
  const db = dbFor(env);
  db.ready ??= ensureSchema(db.connection.query);
  try {
    await db.ready;
  } catch (error) {
    db.ready = null;
    unreachable(error);
  }
  return db;
}

/** The people added in the app. Throws {@link LiveUnavailableError} if the database cannot be reached. */
export async function liveUsers(env: Env = process.env): Promise<UserRepository> {
  const { users } = await readyDb(env);
  // A lost connection is the database being unreachable, with none of the driver's words.
  const guarded =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await call(...args);
      } catch (error) {
        return unreachable(error);
      }
    };
  return {
    list: guarded(users.list),
    find: guarded(users.find),
    add: guarded(users.add),
    remove: guarded(users.remove),
    setRole: guarded(users.setRole),
    setPassword: guarded(users.setPassword),
  };
}

/** Drops the pool (tests, and a changed configuration). */
export async function resetDb(): Promise<void> {
  const holder = globalThis as Holder;
  const current = holder[KEY];
  delete holder[KEY];
  await current?.connection.close().catch(() => {});
}
