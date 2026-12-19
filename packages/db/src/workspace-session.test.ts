import { describe, expect, it } from "vitest";
import { createMemorySnapshotRepository } from "./memory-repository";
import { type SnapshotRepository, UnsupportedSchemaError } from "./types";
import {
  CONFLICT_MESSAGE,
  createWorkspaceSession,
  type WorkspaceCodec,
  WorkspaceConflictError,
} from "./workspace-session";

type Toy = { n: number; log: string[] };

const codec: WorkspaceCodec<Toy> = {
  create: () => ({ n: 0, log: [] }),
  restore: (data) => {
    const { n, log } = data as unknown as Toy;
    return { n, log: [...log] };
  },
  capture: (toy) => ({ schema: 1, n: toy.n, log: [...toy.log] }),
};

const options = { supportedSchemas: [1], currentSchema: 1 };
const TENANT = "office";

function setup() {
  const repository = createMemorySnapshotRepository(options);
  const calls = { load: 0, loadVersion: 0, save: 0 };
  const counted: SnapshotRepository = {
    ...repository,
    async load(t) {
      calls.load += 1;
      return repository.load(t);
    },
    async loadVersion(t) {
      calls.loadVersion += 1;
      return repository.loadVersion(t);
    },
    async save(t, s, v) {
      calls.save += 1;
      return repository.save(t, s, v);
    },
  };
  const session = () => createWorkspaceSession({ repository: counted, tenantId: TENANT, codec });
  return { repository, calls, session };
}

describe("createWorkspaceSession", () => {
  it("creates the first workspace once, and saves nothing for a request that changes nothing", async () => {
    const { repository, calls, session } = setup();
    const opened = await session().open();
    expect(opened.workspace).toEqual({ n: 0, log: [] });
    expect(opened.version).toBe(1);
    expect(await opened.commit()).toBe(false);
    expect(calls.save).toBe(1);
    expect(await repository.loadVersion(TENANT)).toBe(1);
  });

  it("saves a change, and a fresh session (a restart) finds it", async () => {
    const { session } = setup();
    await session().run((toy) => {
      toy.n = 5;
      toy.log.push("hello");
    });
    const afterRestart = await session().open();
    expect(afterRestart.workspace).toEqual({ n: 5, log: ["hello"] });
    expect(afterRestart.version).toBe(2);
  });

  it("reuses what it loaded while the version is unchanged, and reads again when it moved", async () => {
    const { calls, session } = setup();
    const a = session();
    await a.open();
    await a.open();
    await a.open();
    expect(calls.load).toBe(1);
    // Another server saves.
    await session().run((toy) => {
      toy.n = 1;
    });
    const loadsBefore = calls.load;
    expect((await a.open()).workspace.n).toBe(1);
    expect(calls.load).toBe(loadsBefore + 1);
  });

  it("gives every caller its own copy: changing one touches neither the next nor what is saved", async () => {
    const { session } = setup();
    const s = session();
    const first = await s.open();
    first.workspace.n = 99;
    first.workspace.log.push("not committed");
    const second = await s.open();
    expect(second.workspace).toEqual({ n: 0, log: [] });
    expect(second.workspace).not.toBe(first.workspace);
  });

  it("keeps the saved copy after its own save, not the working copy", async () => {
    const { session } = setup();
    const s = session();
    const opened = await s.open();
    opened.workspace.n = 3;
    await opened.commit();
    opened.workspace.n = 1000;
    expect((await s.open()).workspace.n).toBe(3);
  });

  it("saves nothing when the work throws, and passes the error on", async () => {
    const { repository, session } = setup();
    const s = session();
    await expect(
      s.run((toy) => {
        toy.n = 7;
        throw new Error("the model was down");
      }),
    ).rejects.toThrow("the model was down");
    expect(await repository.loadVersion(TENANT)).toBe(1);
    expect((await s.open()).workspace.n).toBe(0);
  });

  it("returns what the work returns, including from async work", async () => {
    const { session } = setup();
    expect(await session().run(async () => "done")).toBe("done");
  });

  it("refuses the second of two overlapping saves with a plain message, and saves nothing of it", async () => {
    const { repository, session } = setup();
    const a = await session().open();
    const b = await session().open();
    a.workspace.log.push("from a");
    b.workspace.log.push("from b");
    expect(await a.commit()).toBe(true);
    const failure = await b.commit().then(
      () => null,
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(WorkspaceConflictError);
    expect((failure as Error).message).toBe(CONFLICT_MESSAGE);
    expect(CONFLICT_MESSAGE).toBe(
      "Someone else changed this file a moment ago. Reload and try again.",
    );
    const stored = await repository.load(TENANT);
    expect(stored?.version).toBe(2);
    expect((stored?.data as unknown as Toy | undefined)?.log).toEqual(["from a"]);
  });

  it("does not re-run work after a lost race unless asked, and runs it again on newer state when asked", async () => {
    const { session } = setup();
    const winner = session();
    const slow = session();
    let runs = 0;
    const slowWork = async (toy: Toy) => {
      runs += 1;
      toy.log.push(`slow saw ${toy.n}`);
      if (runs === 1)
        await winner.run((w) => {
          w.n += 10;
        });
    };
    await expect(slow.run(slowWork)).rejects.toBeInstanceOf(WorkspaceConflictError);
    expect(runs).toBe(1);

    runs = 0;
    await slow.run(slowWork, { retries: 1 });
    expect(runs).toBe(2);
    const now = (await session().open()).workspace;
    expect(now.log).toEqual(["slow saw 20"]);
  });

  it("gives up after its retries, and never retries an error that is not a lost race", async () => {
    const { session } = setup();
    const other = session();
    let runs = 0;
    await expect(
      session().run(
        async (toy) => {
          runs += 1;
          toy.n += 1;
          await other.run((w) => {
            w.n += 100;
          });
        },
        { retries: 2 },
      ),
    ).rejects.toBeInstanceOf(WorkspaceConflictError);
    expect(runs).toBe(3);

    let failures = 0;
    await expect(
      session().run(
        () => {
          failures += 1;
          throw new Error("boom");
        },
        { retries: 5 },
      ),
    ).rejects.toThrow("boom");
    expect(failures).toBe(1);
  });

  it("applies every one of many racing increments exactly once when each retries", async () => {
    const { repository, session } = setup();
    const writers = Array.from({ length: 12 }, session);
    await Promise.all(
      writers.map((w, i) =>
        w.run(
          (toy) => {
            toy.n += 1;
            toy.log.push(`writer ${i}`);
          },
          { retries: 30 },
        ),
      ),
    );
    const final = (await repository.load(TENANT))?.data as unknown as Toy;
    expect(final.n).toBe(12);
    expect([...final.log].sort()).toEqual(
      Array.from({ length: 12 }, (_, i) => `writer ${i}`).sort(),
    );
  });

  it("without retries, racing writers lose cleanly: each save either lands whole or is refused", async () => {
    const { repository, session } = setup();
    const outcomes = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        session().run((toy) => {
          toy.n += 1;
          toy.log.push(`writer ${i}`);
        }),
      ),
    );
    const won = outcomes.filter((o) => o.status === "fulfilled").length;
    expect(won).toBeGreaterThanOrEqual(1);
    for (const o of outcomes) {
      if (o.status === "rejected") expect(o.reason).toBeInstanceOf(WorkspaceConflictError);
    }
    const final = (await repository.load(TENANT))?.data as unknown as Toy;
    expect(final.n).toBe(won);
    expect(final.log).toHaveLength(won);
  });

  it("lets two servers start on an empty database together: one creates it and both use it", async () => {
    const { repository, session } = setup();
    const [a, b] = await Promise.all([session().open(), session().open()]);
    expect(a.version).toBe(1);
    expect(b.version).toBe(1);
    expect(await repository.loadVersion(TENANT)).toBe(1);
  });

  it("gives up with the plain conflict error if the other server's first save has gone", async () => {
    const repository = createMemorySnapshotRepository(options);
    const vanishing: SnapshotRepository = {
      ...repository,
      save: async () => ({ ok: false, reason: "conflict" }),
      load: async () => null,
    };
    const s = createWorkspaceSession({ repository: vanishing, tenantId: TENANT, codec });
    await expect(s.open()).rejects.toBeInstanceOf(WorkspaceConflictError);
  });

  it("creates the workspace again if the saved one is gone", async () => {
    const { repository, session } = setup();
    const s = session();
    await s.open();
    const other = createMemorySnapshotRepository(options);
    const lost: SnapshotRepository = { ...repository, loadVersion: other.loadVersion };
    const s2 = createWorkspaceSession({ repository: lost, tenantId: TENANT, codec });
    // The stand-in database has nothing, so the session starts from a new workspace and saves it.
    expect((await s2.open()).workspace).toEqual({ n: 0, log: [] });
  });

  it("fails closed when what is saved cannot be trusted: it opens nothing and runs nothing", async () => {
    const { repository, session } = setup();
    await session().open();
    const damaged = createWorkspaceSession({
      repository,
      tenantId: TENANT,
      codec: {
        ...codec,
        restore: () => {
          throw new UnsupportedSchemaError(99);
        },
      },
    });
    await expect(damaged.open()).rejects.toBeInstanceOf(UnsupportedSchemaError);
    let ran = false;
    await expect(
      damaged.run(() => {
        ran = true;
      }),
    ).rejects.toBeInstanceOf(UnsupportedSchemaError);
    expect(ran).toBe(false);
  });

  it("forget() makes the next open read everything again", async () => {
    const { calls, session } = setup();
    const s = session();
    await s.open();
    const before = calls.load;
    s.forget();
    await s.open();
    expect(calls.load).toBe(before + 1);
  });
});
