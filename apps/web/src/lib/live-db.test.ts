import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@clearfile/db", async (original) =>
  (await import("./test-support/live-db")).withPglite(await original()),
);

import { dbFor, liveUsers, readyDb, resetDb, unreachable } from "./live-db";
import { LiveUnavailableError } from "./live-mode";
import { freshDatabase, liveEnv, testDb } from "./test-support/live-db";

afterEach(async () => {
  await resetDb();
  await freshDatabase();
});

describe("liveUsers", () => {
  it("creates the table on first use and keeps the people it is given", async () => {
    const users = await liveUsers(liveEnv());
    expect(await users.list()).toEqual([]);
    expect(
      await users.add({
        email: "ada@example.test",
        name: "Ada Example",
        role: "closer",
        hash: "scrypt$synthetic",
        createdBy: "max@example.test",
        createdAt: 1,
      }),
    ).toBe("added");
    expect((await (await liveUsers(liveEnv())).find("ada@example.test"))?.name).toBe("Ada Example");
  });

  it("says the database could not be reached, with none of the driver's words, from every method", async () => {
    const users = await liveUsers(liveEnv());
    testDb.down = true;
    const person = {
      email: "ada@example.test",
      name: "Ada Example",
      role: "closer" as const,
      hash: "h",
      createdBy: "max@example.test",
      createdAt: 1,
    };
    for (const call of [
      () => users.list(),
      () => users.find("a@example.test"),
      () => users.add(person),
      () => users.remove("a@example.test", 0),
      () => users.setRole("a@example.test", "closer", 0),
      () => users.setPassword("a@example.test", "h", 1),
    ]) {
      const error = (await call().catch((caught: unknown) => caught)) as Error;
      expect(error).toBeInstanceOf(LiveUnavailableError);
      expect(error.message).not.toMatch(/ECONNREFUSED|synthetic/);
    }
  });

  it("is a plain error when live mode is not set up", async () => {
    await expect(liveUsers({})).rejects.toThrow(LiveUnavailableError);
    await expect(liveUsers(liveEnv({ DATABASE_URL: "" }))).rejects.toThrow(
      "Live mode is on but the database is not set up.",
    );
  });
});

describe("readyDb and dbFor", () => {
  it("reuses the pool for the same address and makes a new one when it changes", async () => {
    const first = dbFor(liveEnv());
    expect(dbFor(liveEnv())).toBe(first);
    const other = dbFor(
      liveEnv({ DATABASE_URL: "postgres://u:p@other.synthetic.test:5432/office" }),
    );
    expect(other).not.toBe(first);
  });

  it("forgets a failed start, so the next request tries again", async () => {
    testDb.down = true;
    await expect(readyDb(liveEnv())).rejects.toThrow(LiveUnavailableError);
    testDb.down = false;
    expect((await readyDb(liveEnv())).users).toBeDefined();
  });

  it("is safe to reset with nothing open", async () => {
    await resetDb();
    await expect(resetDb()).resolves.toBeUndefined();
  });
});

describe("unreachable", () => {
  it("keeps its own errors and hides everything else", () => {
    const own = new LiveUnavailableError("already plain");
    expect(() => unreachable(own)).toThrow(own);
    expect(() => unreachable(new Error("connect ECONNREFUSED 10.0.0.1"))).toThrow(
      "The workspace database could not be reached.",
    );
  });
});
