import { MIGRATIONS } from "./migrations";
import {
  checkSchema,
  NO_SNAPSHOT_YET,
  type RepositoryOptions,
  type SaveOutcome,
  type SnapshotDocument,
  type SnapshotRepository,
  type StoredSnapshot,
} from "./types";

/** The only thing the repository needs from a driver: run one statement, get the rows back. */
export type QueryFn = (
  sql: string,
  params?: readonly unknown[],
) => Promise<{ rows: Record<string, unknown>[] }>;

/** Postgres cannot keep a NUL character inside jsonb, so say so plainly instead of failing late. */
const NUL_ESCAPE = /(?<!\\)(?:\\\\)*\\u0000/;

function toJson(snapshot: SnapshotDocument): string {
  const json = JSON.stringify(snapshot);
  if (NUL_ESCAPE.test(json)) {
    throw new Error("The workspace holds a NUL character, which the database cannot store.");
  }
  return json;
}

function parseData(value: unknown): unknown {
  return typeof value === "string" ? JSON.parse(value) : value;
}

/** Rows come back with `version` as a string (bigint) from some drivers and a number from others. */
function toVersion(value: unknown): number {
  const version = Number(value);
  if (!Number.isSafeInteger(version)) throw new Error("The database returned an unusable version.");
  return version;
}

/**
 * Creates every table that is missing (the snapshots and the people added in the app). Safe to run
 * on every start, and from several servers at once.
 */
export async function ensureSchema(query: QueryFn): Promise<void> {
  for (const statement of MIGRATIONS) {
    try {
      await query(statement);
    } catch {
      // Two servers starting for the first time can both try to create the table, and the
      // loser gets a duplicate error. The second try is then a no-op, or fails for real.
      await query(statement);
    }
  }
}

/**
 * Snapshots in the `workspace_snapshots` table. It works with any driver that can run a
 * parameterised statement (`pg` in the app, pglite in tests). It never names a prepared
 * statement, so it is safe behind a pooled connection (Neon, PgBouncer).
 */
export function createPostgresSnapshotRepository(
  query: QueryFn,
  options: RepositoryOptions,
): SnapshotRepository {
  const writable = { ...options, supportedSchemas: [options.currentSchema] };
  return {
    ensureSchema: () => ensureSchema(query),
    async ping() {
      await query("select 1 as ok");
    },
    async load(tenantId): Promise<StoredSnapshot | null> {
      const { rows } = await query(
        "select version, data, updated_at from workspace_snapshots where tenant_id = $1",
        [tenantId],
      );
      const row = rows[0];
      if (row === undefined) return null;
      return {
        version: toVersion(row.version),
        data: checkSchema(parseData(row.data), options),
        updatedAt: new Date(row.updated_at as string | Date).toISOString(),
      };
    },
    async loadVersion(tenantId) {
      const { rows } = await query("select version from workspace_snapshots where tenant_id = $1", [
        tenantId,
      ]);
      const row = rows[0];
      return row === undefined ? null : toVersion(row.version);
    },
    async save(tenantId, snapshot, expectedVersion): Promise<SaveOutcome> {
      checkSchema(snapshot, writable);
      const json = toJson(snapshot);
      const { rows } =
        expectedVersion === NO_SNAPSHOT_YET
          ? await query(
              `insert into workspace_snapshots (tenant_id, version, data)
               values ($1, 1, $2::jsonb)
               on conflict (tenant_id) do nothing
               returning version`,
              [tenantId, json],
            )
          : await query(
              `update workspace_snapshots
                  set version = version + 1, data = $3::jsonb, updated_at = now()
                where tenant_id = $1 and version = $2
                returning version`,
              [tenantId, expectedVersion, json],
            );
      const row = rows[0];
      return row === undefined
        ? { ok: false, reason: "conflict" }
        : { ok: true, version: toVersion(row.version) };
    },
  };
}
