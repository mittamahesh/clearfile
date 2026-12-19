import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMemorySnapshotRepository } from "./memory-repository";
import { MIGRATIONS } from "./migrations";
import { createPostgresSnapshotRepository, type QueryFn } from "./postgres-repository";
import {
  NO_SNAPSHOT_YET,
  type RepositoryOptions,
  type SnapshotDocument,
  type SnapshotRepository,
  UnsupportedSchemaError,
} from "./types";

const options: RepositoryOptions = { supportedSchemas: [1], currentSchema: 1 };
const doc = (extra: Record<string, unknown> = {}): SnapshotDocument => ({ schema: 1, ...extra });

const pglite = new PGlite();
const pgliteQuery: QueryFn = async (sql, params) => ({
  rows: (await pglite.query(sql, params === undefined ? undefined : [...params])).rows as Record<
    string,
    unknown
  >[],
});

beforeAll(async () => {
  await pglite.waitReady;
});
afterAll(async () => {
  await pglite.close();
});

let tenantCounter = 0;
/** A tenant id nobody used before, so the shared pglite database needs no cleaning between tests. */
const freshTenant = (): string => {
  tenantCounter += 1;
  return `tenant-${tenantCounter}`;
};

const implementations: Array<[string, () => SnapshotRepository]> = [
  ["memory", () => createMemorySnapshotRepository(options)],
  ["postgres (pglite)", () => createPostgresSnapshotRepository(pgliteQuery, options)],
];

describe.each(implementations)("snapshot repository: %s", (_name, make) => {
  it("creates the schema, and again without harm", async () => {
    const repo = make();
    await repo.ensureSchema();
    await repo.ensureSchema();
    await expect(repo.ping()).resolves.toBeUndefined();
  });

  it("has nothing for a tenant that never saved", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    expect(await repo.load(tenant)).toBeNull();
    expect(await repo.loadVersion(tenant)).toBeNull();
  });

  it("round trips a document exactly, with the version going up by one", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    const data = doc({
      text: 'Zoë   "quoted" back\\slash \\u0041 newline\n',
      cents: 123_456_789_012,
      nested: { list: [1, null, "x", { deep: true }], empty: {}, none: null },
    });
    expect(await repo.save(tenant, data, NO_SNAPSHOT_YET)).toEqual({ ok: true, version: 1 });
    const loaded = await repo.load(tenant);
    expect(loaded?.version).toBe(1);
    expect(loaded?.data).toEqual(data);
    expect(Number.isNaN(Date.parse(loaded?.updatedAt ?? ""))).toBe(false);
    expect(await repo.loadVersion(tenant)).toBe(1);
    expect(await repo.save(tenant, doc({ n: 2 }), 1)).toEqual({ ok: true, version: 2 });
    expect((await repo.load(tenant))?.data).toEqual(doc({ n: 2 }));
  });

  it("hands out copies: changing a loaded or saved document changes nothing stored", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    const data = doc({ list: [1] });
    await repo.save(tenant, data, NO_SNAPSHOT_YET);
    (data.list as number[]).push(2);
    const first = await repo.load(tenant);
    expect(first).not.toBeNull();
    (first?.data.list as number[] | undefined)?.push(3);
    expect((await repo.load(tenant))?.data.list).toEqual([1]);
  });

  it("refuses a save made on a stale version and writes nothing", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    await repo.save(tenant, doc({ n: 1 }), NO_SNAPSHOT_YET);
    await repo.save(tenant, doc({ n: 2 }), 1);
    expect(await repo.save(tenant, doc({ n: 3 }), 1)).toEqual({ ok: false, reason: "conflict" });
    expect(await repo.save(tenant, doc({ n: 4 }), 99)).toEqual({ ok: false, reason: "conflict" });
    const now = await repo.load(tenant);
    expect(now?.version).toBe(2);
    expect(now?.data.n).toBe(2);
  });

  it("refuses to create a tenant's first snapshot twice", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    await repo.save(tenant, doc({ who: "first" }), NO_SNAPSHOT_YET);
    expect(await repo.save(tenant, doc({ who: "second" }), NO_SNAPSHOT_YET)).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect((await repo.load(tenant))?.data.who).toBe("first");
  });

  it("lets exactly one of two writers racing from the same version win", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    await repo.save(tenant, doc({ n: 0 }), NO_SNAPSHOT_YET);
    const outcomes = await Promise.all(
      Array.from({ length: 8 }, (_, i) => repo.save(tenant, doc({ writer: i }), 1)),
    );
    expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
    expect(outcomes.filter((outcome) => !outcome.ok)).toHaveLength(7);
    const winner = outcomes.findIndex((outcome) => outcome.ok);
    const stored = await repo.load(tenant);
    expect(stored?.version).toBe(2);
    expect(stored?.data.writer).toBe(winner);
  });

  it("lets exactly one of several racing first saves win", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, (_, i) => repo.save(tenant, doc({ writer: i }), NO_SNAPSHOT_YET)),
    );
    expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1);
    expect((await repo.load(tenant))?.version).toBe(1);
  });

  it("never shows one tenant another's snapshot, version or conflict", async () => {
    const repo = make();
    await repo.ensureSchema();
    const [a, b] = [freshTenant(), freshTenant()];
    await repo.save(a, doc({ owner: "a" }), NO_SNAPSHOT_YET);
    expect(await repo.load(b)).toBeNull();
    expect(await repo.loadVersion(b)).toBeNull();
    // B's first save is not blocked by A's, and each keeps its own version line.
    expect(await repo.save(b, doc({ owner: "b" }), NO_SNAPSHOT_YET)).toEqual({
      ok: true,
      version: 1,
    });
    expect(await repo.save(a, doc({ owner: "a2" }), 1)).toEqual({ ok: true, version: 2 });
    expect((await repo.load(a))?.data.owner).toBe("a2");
    expect((await repo.load(b))?.data.owner).toBe("b");
    expect(await repo.save(b, doc({ owner: "b2" }), 2)).toEqual({ ok: false, reason: "conflict" });
  });

  it("refuses to write a snapshot with a schema version it does not write", async () => {
    const repo = make();
    await repo.ensureSchema();
    const tenant = freshTenant();
    await expect(repo.save(tenant, { schema: 2 }, NO_SNAPSHOT_YET)).rejects.toBeInstanceOf(
      UnsupportedSchemaError,
    );
    await expect(
      repo.save(tenant, { nothing: true } as unknown as SnapshotDocument, NO_SNAPSHOT_YET),
    ).rejects.toBeInstanceOf(UnsupportedSchemaError);
    expect(await repo.load(tenant)).toBeNull();
  });
});

describe("a stored snapshot from an unknown schema (Postgres)", () => {
  it.each([
    [{ schema: 2, tenant: "from a newer server" }],
    [{ tenant: "no schema at all" }],
    [{ schema: "1" }],
  ])("fails closed on load: %j", async (stored) => {
    const repo = createPostgresSnapshotRepository(pgliteQuery, options);
    await repo.ensureSchema();
    const tenant = freshTenant();
    await pgliteQuery(
      "insert into workspace_snapshots (tenant_id, version, data) values ($1, 1, $2::jsonb)",
      [tenant, JSON.stringify(stored)],
    );
    await expect(repo.load(tenant)).rejects.toBeInstanceOf(UnsupportedSchemaError);
    // The cheap version check does not read the document, so it still answers.
    expect(await repo.loadVersion(tenant)).toBe(1);
  });

  it("reads an older schema the server still supports, and writes only the current one", async () => {
    const both: RepositoryOptions = { supportedSchemas: [1, 2], currentSchema: 2 };
    const repo = createPostgresSnapshotRepository(pgliteQuery, both);
    await repo.ensureSchema();
    const tenant = freshTenant();
    await pgliteQuery(
      "insert into workspace_snapshots (tenant_id, version, data) values ($1, 1, $2::jsonb)",
      [tenant, JSON.stringify({ schema: 1 })],
    );
    expect((await repo.load(tenant))?.data.schema).toBe(1);
    await expect(repo.save(tenant, { schema: 1 }, 1)).rejects.toBeInstanceOf(
      UnsupportedSchemaError,
    );
    expect(await repo.save(tenant, { schema: 2 }, 1)).toEqual({ ok: true, version: 2 });
  });
});

describe("the Postgres repository on its own", () => {
  it("accepts a driver that returns the document as text and the version as a string", async () => {
    const rows: Record<string, unknown>[] = [
      { version: "7", data: '{"schema":1,"a":1}', updated_at: "2026-01-02T03:04:05Z" },
    ];
    const repo = createPostgresSnapshotRepository(async () => ({ rows }), options);
    expect(await repo.load("t")).toEqual({
      version: 7,
      data: { schema: 1, a: 1 },
      updatedAt: "2026-01-02T03:04:05.000Z",
    });
    rows[0] = { version: "not a number" };
    await expect(repo.loadVersion("t")).rejects.toThrow("unusable version");
  });

  it("says plainly that a NUL character cannot be stored, instead of failing in the database", async () => {
    const repo = createPostgresSnapshotRepository(pgliteQuery, options);
    await repo.ensureSchema();
    const tenant = freshTenant();
    await expect(repo.save(tenant, doc({ text: "a\u0000b" }), NO_SNAPSHOT_YET)).rejects.toThrow(
      "NUL character",
    );
    // A backslash followed by the letters u0000 is ordinary text and is stored.
    const text = "path\\u0000";
    expect(await repo.save(tenant, doc({ text }), NO_SNAPSHOT_YET)).toEqual({
      ok: true,
      version: 1,
    });
    expect((await repo.load(tenant))?.data.text).toBe(text);
  });

  it("tries a failed schema statement once more, and then gives up for real", async () => {
    let calls = 0;
    const flaky: QueryFn = async () => {
      calls += 1;
      if (calls === 1) throw new Error("duplicate key value violates unique constraint");
      return { rows: [] };
    };
    await createPostgresSnapshotRepository(flaky, options).ensureSchema();
    // The first statement fails once and is tried again; every other statement runs once.
    expect(calls).toBe(MIGRATIONS.length + 1);
    const down: QueryFn = async () => {
      throw new Error("connection refused");
    };
    await expect(createPostgresSnapshotRepository(down, options).ensureSchema()).rejects.toThrow(
      "connection refused",
    );
  });
});
