import {
  checkSchema,
  NO_SNAPSHOT_YET,
  type RepositoryOptions,
  type SaveOutcome,
  type SnapshotDocument,
  type SnapshotRepository,
  type StoredSnapshot,
} from "./types";

/** What a JSON column does to a value: undefined is dropped, and nothing keeps a reference. */
const asStored = (data: SnapshotDocument): SnapshotDocument =>
  JSON.parse(JSON.stringify(data)) as SnapshotDocument;

/** For tests. It behaves like the Postgres repository, including copies and the version check. */
export function createMemorySnapshotRepository(options: RepositoryOptions): SnapshotRepository {
  const rows = new Map<string, StoredSnapshot>();
  return {
    async ensureSchema() {},
    async ping() {},
    async load(tenantId) {
      const row = rows.get(tenantId);
      if (row === undefined) return null;
      return { ...row, data: checkSchema(asStored(row.data), options) };
    },
    async loadVersion(tenantId) {
      return rows.get(tenantId)?.version ?? null;
    },
    async save(tenantId, snapshot, expectedVersion): Promise<SaveOutcome> {
      checkSchema(snapshot, { ...options, supportedSchemas: [options.currentSchema] });
      const current = rows.get(tenantId)?.version ?? NO_SNAPSHOT_YET;
      if (current !== expectedVersion) return { ok: false, reason: "conflict" };
      const version = current + 1;
      rows.set(tenantId, {
        version,
        data: asStored(snapshot),
        updatedAt: new Date().toISOString(),
      });
      return { ok: true, version };
    },
  };
}
