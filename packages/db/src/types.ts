/**
 * One tenant's whole workspace as one JSON document. The package does not look inside it except
 * for `schema`, the version of its envelope (docs/decisions/0014-live-workspace-persistence.md).
 */
export type SnapshotDocument = { schema: number } & Record<string, unknown>;

export interface StoredSnapshot {
  /** Starts at 1 on the first save and goes up by exactly 1 on every save. */
  version: number;
  data: SnapshotDocument;
  /** When it was last saved, as an ISO 8601 timestamp. */
  updatedAt: string;
}

/** Pass this as `expectedVersion` to create a tenant's first snapshot. */
export const NO_SNAPSHOT_YET = 0;

export type SaveOutcome =
  | { ok: true; version: number }
  /** Someone saved first (or the tenant's first snapshot already exists). Nothing was written. */
  | { ok: false; reason: "conflict" };

export interface SnapshotRepository {
  /** Creates what is missing. Safe to run on every start, and from several servers at once. */
  ensureSchema(): Promise<void>;
  /** The newest snapshot, or null when the tenant has none yet. Never returns another tenant's. */
  load(tenantId: string): Promise<StoredSnapshot | null>;
  /** Only the version: the cheap check that says whether a cached copy is still current. */
  loadVersion(tenantId: string): Promise<number | null>;
  /**
   * Compare-and-swap. Writes only if the stored version is still `expectedVersion`
   * ({@link NO_SNAPSHOT_YET} for none); otherwise writes nothing and says "conflict".
   */
  save(tenantId: string, snapshot: SnapshotDocument, expectedVersion: number): Promise<SaveOutcome>;
  /** Resolves when the database answers; rejects when it cannot be reached. */
  ping(): Promise<void>;
}

/** A stored or offered snapshot has a schema version this code does not know. It fails closed. */
export class UnsupportedSchemaError extends Error {
  constructor(readonly found: unknown) {
    super(
      `The saved workspace has a schema version this server does not understand: ${String(found)}`,
    );
    this.name = "UnsupportedSchemaError";
  }
}

export interface RepositoryOptions {
  /** The schema versions this server can read. A snapshot with any other version is refused. */
  supportedSchemas: readonly number[];
  /** The one it writes. */
  currentSchema: number;
}

export function checkSchema(data: unknown, options: RepositoryOptions): SnapshotDocument {
  const schema =
    typeof data === "object" && data !== null ? (data as { schema?: unknown }).schema : undefined;
  if (typeof schema !== "number" || !options.supportedSchemas.includes(schema)) {
    throw new UnsupportedSchemaError(schema);
  }
  return data as SnapshotDocument;
}
