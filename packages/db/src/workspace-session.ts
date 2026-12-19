import { NO_SNAPSHOT_YET, type SnapshotDocument, type SnapshotRepository } from "./types";

/** Said to a person, so it is plain words and no jargon. */
export const CONFLICT_MESSAGE =
  "Someone else changed this file a moment ago. Reload and try again.";

/** Another save got in first. Nothing of this request was saved. */
export class WorkspaceConflictError extends Error {
  constructor() {
    super(CONFLICT_MESSAGE);
    this.name = "WorkspaceConflictError";
  }
}

/** How a workspace is made, turned into a snapshot and made again. The package knows nothing else. */
export interface WorkspaceCodec<W> {
  /** The very first workspace, when nothing has been saved yet. */
  create(): W;
  /** A fresh, independent workspace from a saved snapshot. Throws on one it cannot trust. */
  restore(data: SnapshotDocument): W;
  /** A snapshot of the workspace's current state. */
  capture(workspace: W): SnapshotDocument;
}

export interface OpenWorkspace<W> {
  workspace: W;
  /** The saved version this copy was made from. */
  version: number;
  /**
   * Saves the copy if it changed since it was opened. Returns whether anything was saved. Throws
   * {@link WorkspaceConflictError}, saving nothing, if someone else saved first.
   */
  commit(): Promise<boolean>;
}

export interface WorkspaceSession<W> {
  /** A fresh copy of the newest saved workspace. Never shares state with another copy. */
  open(): Promise<OpenWorkspace<W>>;
  /**
   * Runs `fn` on a fresh copy and saves the result if it changed. If `fn` throws, nothing is
   * saved. With `retries`, a lost race re-runs `fn` on the newer state: only for work that has no
   * effect outside the workspace, because a re-run does it again.
   */
  run<T>(fn: (workspace: W) => T | Promise<T>, options?: { retries?: number }): Promise<T>;
  /** Forgets what was loaded, so the next open reads it all again. */
  forget(): void;
}

/**
 * Each request works on its own copy rebuilt from a saved snapshot; the snapshot is kept in memory
 * by version, and one `select version` says whether it is still current. Saving is a
 * compare-and-swap, so two servers can never overwrite each other's work. See ADR 0014.
 */
export function createWorkspaceSession<W>(options: {
  repository: SnapshotRepository;
  tenantId: string;
  codec: WorkspaceCodec<W>;
}): WorkspaceSession<W> {
  const { repository, tenantId, codec } = options;
  let cached: { version: number; data: SnapshotDocument } | null = null;

  async function newest(): Promise<{ version: number; data: SnapshotDocument }> {
    const version = await repository.loadVersion(tenantId);
    if (version !== null && cached?.version === version) return cached;
    const stored = await repository.load(tenantId);
    if (stored !== null) {
      cached = { version: stored.version, data: stored.data };
      return cached;
    }
    cached = null;
    return created();
  }

  /** Saves the first workspace. If another server did that a moment ago, theirs is the one. */
  async function created(): Promise<{ version: number; data: SnapshotDocument }> {
    const data = codec.capture(codec.create());
    const saved = await repository.save(tenantId, data, NO_SNAPSHOT_YET);
    if (saved.ok) {
      cached = { version: saved.version, data: JSON.parse(JSON.stringify(data)) };
      return cached;
    }
    const stored = await repository.load(tenantId);
    if (stored === null) throw new WorkspaceConflictError();
    cached = { version: stored.version, data: stored.data };
    return cached;
  }

  async function open(): Promise<OpenWorkspace<W>> {
    const base = await newest();
    const workspace = codec.restore(base.data);
    const unchanged = JSON.stringify(codec.capture(workspace));
    return {
      workspace,
      version: base.version,
      async commit() {
        const data = codec.capture(workspace);
        const text = JSON.stringify(data);
        if (text === unchanged) return false;
        const saved = await repository.save(tenantId, data, base.version);
        if (!saved.ok) {
          cached = null;
          throw new WorkspaceConflictError();
        }
        cached = { version: saved.version, data: JSON.parse(text) };
        return true;
      },
    };
  }

  return {
    open,
    async run(fn, { retries = 0 } = {}) {
      for (let attempt = 0; ; attempt += 1) {
        const opened = await open();
        const result = await fn(opened.workspace);
        try {
          await opened.commit();
          return result;
        } catch (error) {
          if (!(error instanceof WorkspaceConflictError) || attempt >= retries) throw error;
        }
      }
    },
    forget() {
      cached = null;
    },
  };
}
