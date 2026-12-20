import { PGlite } from "@electric-sql/pglite";
import { passwordEnv } from "./auth-fixtures";

/** A made-up address. Nothing connects to it: `connectPg` is replaced by {@link withPglite}. */
export const TEST_DATABASE_URL = "postgres://user:synthetic-password@db.synthetic.test:5432/office";

/** The server environment of a live workspace with sign-in set up, plus anything extra. */
export const liveEnv = (extra: Record<string, string> = {}): Record<string, string> =>
  passwordEnv({ WORKSPACE_MODE: "live", DATABASE_URL: TEST_DATABASE_URL, ...extra });

/**
 * What the fake database does right now. `down` makes every query fail like a lost connection.
 * `beforeSave` runs once, just before the next save reaches the database: a way to let someone
 * else save first.
 */
export const testDb = {
  down: false,
  beforeSave: null as (() => Promise<void>) | null,
  pglite: new PGlite(),
};

/**
 * Waits until the in-process Postgres has booted. It starts booting when this file is first
 * imported, but booting is WebAssembly work that takes a second or two on a busy machine, and
 * nothing waits for it, so the first test to touch the database used to pay for it inside its
 * own five seconds. A suite calls this once from `beforeAll`, with a hook timeout that fits a
 * boot, so the tests themselves keep the default timeout.
 */
export async function bootDatabase(): Promise<void> {
  await testDb.pglite.waitReady;
}

/** An empty database again, for the next test. */
export async function freshDatabase(): Promise<void> {
  testDb.down = false;
  testDb.beforeSave = null;
  await testDb.pglite.query("drop table if exists workspace_snapshots");
  await testDb.pglite.query("drop table if exists app_users");
}

/**
 * Use inside `vi.mock("@clearfile/db", ...)`: everything real, except that `connectPg` talks to an
 * in-process Postgres (pglite). The real repository, SQL and session run on top of it.
 */
export function withPglite<T extends object>(real: T): T {
  return {
    ...real,
    connectPg: () => ({
      query: async (sql: string, params?: readonly unknown[]) => {
        if (testDb.down) throw new Error("connect ECONNREFUSED db.synthetic.test:5432");
        if (sql.startsWith("update workspace_snapshots") && testDb.beforeSave !== null) {
          const hook = testDb.beforeSave;
          testDb.beforeSave = null;
          await hook();
        }
        const result = await testDb.pglite.query(
          sql,
          params === undefined ? undefined : [...params],
        );
        return { rows: result.rows as Record<string, unknown>[] };
      },
      close: async () => {},
    }),
  };
}
