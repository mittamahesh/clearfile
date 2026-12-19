import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPostgresSnapshotRepository, type QueryFn } from "./postgres-repository";
import { createPostgresUserRepository, type NewStoredUser } from "./user-repository";

const pglite = new PGlite();
const query: QueryFn = async (sql, params) => ({
  rows: (await pglite.query(sql, params === undefined ? undefined : [...params])).rows as Record<
    string,
    unknown
  >[],
});
const repo = createPostgresUserRepository(query);

beforeAll(async () => {
  await pglite.waitReady;
  await createPostgresSnapshotRepository(query, {
    supportedSchemas: [1],
    currentSchema: 1,
  }).ensureSchema();
});
afterAll(() => pglite.close());
beforeEach(async () => {
  await pglite.query("delete from app_users");
});

const person = (changes: Partial<NewStoredUser> = {}): NewStoredUser => ({
  email: "ada@example.test",
  name: "Ada Example",
  role: "processor",
  hash: "scrypt$synthetic-hash-for-tests",
  createdBy: "max@example.test",
  createdAt: 1_000,
  ...changes,
});

describe("people added in the app", () => {
  it("adds a person and reads them back, in the order they were added", async () => {
    expect(await repo.list()).toEqual([]);
    expect(await repo.add(person({ createdAt: 2_000, email: "later@example.test" }))).toBe("added");
    expect(await repo.add(person())).toBe("added");
    expect((await repo.list()).map((p) => p.email)).toEqual([
      "ada@example.test",
      "later@example.test",
    ]);
    expect(await repo.find("ada@example.test")).toEqual({
      ...person(),
      validFrom: 1_000,
    });
  });

  it("keeps the email lower case, finds it in any case, and never overwrites a repeat", async () => {
    expect(
      await repo.add(person({ email: "Ada@Example.TEST", createdBy: "Max@Example.TEST" })),
    ).toBe("added");
    expect(await repo.find("  ADA@example.test ")).toMatchObject({
      email: "ada@example.test",
      createdBy: "max@example.test",
    });
    expect(await repo.add(person({ name: "Someone Else", hash: "scrypt$other" }))).toBe("exists");
    expect(await repo.find("ada@example.test")).toMatchObject({ name: "Ada Example" });
    expect(await repo.find("nobody@example.test")).toBeNull();
  });

  it("refuses a bad role or an email that is not lower case at the database itself", async () => {
    await expect(
      pglite.query(
        "insert into app_users values ('x@example.test', 'X', 'client', 'h', 'a', 1, 1)",
      ),
    ).rejects.toThrow();
    await expect(
      pglite.query(
        "insert into app_users values ('X@example.test', 'X', 'closer', 'h', 'a', 1, 1)",
      ),
    ).rejects.toThrow();
  });

  it("removes a person, and says so when they are not there", async () => {
    await repo.add(person());
    expect(await repo.remove("ADA@example.test", 0)).toBe("removed");
    expect(await repo.find("ada@example.test")).toBeNull();
    expect(await repo.remove("ada@example.test", 0)).toBe("not-found");
  });

  it("will not remove the last manager, counting managers outside the table", async () => {
    await repo.add(person({ email: "m1@example.test", role: "manager" }));
    expect(await repo.remove("m1@example.test", 0)).toBe("last-manager");
    expect(await repo.find("m1@example.test")).not.toBeNull();
    expect(await repo.remove("m1@example.test", 1)).toBe("removed");
  });

  it("will remove one of two managers, but not the second", async () => {
    await repo.add(person({ email: "m1@example.test", role: "manager" }));
    await repo.add(person({ email: "m2@example.test", role: "manager" }));
    expect(await repo.remove("m1@example.test", 0)).toBe("removed");
    expect(await repo.remove("m2@example.test", 0)).toBe("last-manager");
  });

  it("changes a role, and will not demote the last manager", async () => {
    await repo.add(person());
    expect(await repo.setRole("ada@example.test", "closer", 0)).toBe("changed");
    expect(await repo.find("ada@example.test")).toMatchObject({ role: "closer" });
    expect(await repo.setRole("nobody@example.test", "closer", 0)).toBe("not-found");

    await repo.add(person({ email: "m1@example.test", role: "manager" }));
    expect(await repo.setRole("m1@example.test", "closer", 0)).toBe("last-manager");
    expect(await repo.setRole("m1@example.test", "manager", 0)).toBe("changed");
    expect(await repo.setRole("m1@example.test", "closer", 1)).toBe("changed");
  });

  it("lets a person become a manager, and then lets one of two managers step down", async () => {
    await repo.add(person({ email: "m1@example.test", role: "manager" }));
    await repo.add(person());
    expect(await repo.setRole("ada@example.test", "manager", 0)).toBe("changed");
    expect(await repo.setRole("m1@example.test", "processor", 0)).toBe("changed");
    expect(await repo.setRole("ada@example.test", "processor", 0)).toBe("last-manager");
  });

  it("changes the password hash and moves validFrom, and says when nobody matched", async () => {
    await repo.add(person());
    expect(await repo.setPassword("ADA@example.test", "scrypt$new", 5_000)).toBe(true);
    expect(await repo.find("ada@example.test")).toMatchObject({
      hash: "scrypt$new",
      validFrom: 5_000,
      createdAt: 1_000,
    });
    expect(await repo.setPassword("nobody@example.test", "scrypt$new", 5_000)).toBe(false);
  });

  it("answers when two managers remove each other at once: one of them stays", async () => {
    await repo.add(person({ email: "m1@example.test", role: "manager" }));
    await repo.add(person({ email: "m2@example.test", role: "manager" }));
    const results = await Promise.all([
      repo.remove("m1@example.test", 0),
      repo.remove("m2@example.test", 0),
    ]);
    expect(results.filter((r) => r === "removed")).toHaveLength(1);
    expect(await repo.list()).toHaveLength(1);
  });
});
