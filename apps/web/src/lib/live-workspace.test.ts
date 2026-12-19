import { SnapshotFormatError } from "@clearfile/workflows";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveUnavailableError } from "./live-mode";
import { databaseStatus, openLive, resetLive } from "./live-workspace";
import { freshDatabase, liveEnv, testDb } from "./test-support/live-db";
import { openExampleFile } from "./test-support/live-seed";

vi.mock("@clearfile/db", async (original) =>
  (await import("./test-support/live-db")).withPglite(await original()),
);

afterEach(async () => {
  await resetLive();
  await freshDatabase();
});

describe("openLive", () => {
  it("creates the table and the empty office on first use, and saves only when something changed", async () => {
    const first = await openLive(liveEnv());
    expect(first.rt.ctx.store.files.list("office")).toEqual([]);
    expect(await first.commit()).toBe(false);
    openExampleFile(first.rt.ctx, "file-1", "1 Example Lane");
    expect(await first.commit()).toBe(true);
    const second = await openLive(liveEnv());
    expect(second.rt.ctx.store.files.list("office").map((f) => f.id)).toEqual(["file-1"]);
  });

  it("gives each open its own copy", async () => {
    const [a, b] = [await openLive(liveEnv()), await openLive(liveEnv())];
    openExampleFile(a.rt.ctx, "file-a", "1 Example Lane");
    expect(b.rt.ctx.store.files.list("office")).toEqual([]);
  });

  it("makes the AI live when a key is set, from the environment it was given", async () => {
    expect((await openLive(liveEnv())).rt.mode).toBe("recorded");
    expect((await openLive(liveEnv({ MODELGATE_API_KEY: "test-only" }))).rt.mode).toBe("live");
  });

  it("builds a new connection when the configuration changes, and keeps the saved office", async () => {
    const first = await openLive(liveEnv({ OFFICE_NAME: "First Office" }));
    expect(first.rt.ctx.store.tenants.get("office")?.name).toBe("First Office");
    expect((await openLive(liveEnv({ OFFICE_NAME: "First Office" }))).rt.workspace).toBe("live");
    const renamed = await openLive(liveEnv({ OFFICE_NAME: "Second Office" }));
    expect(renamed.rt.ctx.store.tenants.get("office")?.name).toBe("Second Office");
  });

  it("says the workspace is not set up, never connecting, when the address is missing", async () => {
    await expect(openLive(liveEnv({ DATABASE_URL: "" }))).rejects.toThrow(
      "Live mode is on but the database is not set up.",
    );
    await expect(openLive({})).rejects.toThrow(LiveUnavailableError);
  });

  it("says the database could not be reached, with none of the driver's words, and tries again later", async () => {
    testDb.down = true;
    const error = (await openLive(liveEnv()).catch((caught: unknown) => caught)) as Error;
    expect(error).toBeInstanceOf(LiveUnavailableError);
    expect(error.message).not.toMatch(/ECONNREFUSED|synthetic/);
    expect(error.cause).toBeUndefined();
    testDb.down = false;
    expect((await openLive(liveEnv())).rt.workspace).toBe("live");
  });

  it("says the same when the connection is lost while opening or saving", async () => {
    const opened = await openLive(liveEnv());
    openExampleFile(opened.rt.ctx, "file-1", "1 Example Lane");
    testDb.down = true;
    await expect(opened.commit()).rejects.toThrow(LiveUnavailableError);
    await expect(openLive(liveEnv())).rejects.toThrow(LiveUnavailableError);
  });

  it("refuses a saved office it cannot read, as it is, instead of repairing it", async () => {
    await openLive(liveEnv());
    await testDb.pglite.query(
      `update workspace_snapshots set data = jsonb_set(data, '{auditHead}', '"not-the-head"') where tenant_id = 'office'`,
    );
    await resetLive();
    await expect(openLive(liveEnv())).rejects.toBeInstanceOf(SnapshotFormatError);
  });
});

describe("databaseStatus", () => {
  it("is not-configured outside a ready live workspace, ok when the database answers, unreachable when it does not", async () => {
    expect(await databaseStatus({})).toBe("not-configured");
    expect(await databaseStatus(liveEnv({ DATABASE_URL: "" }))).toBe("not-configured");
    expect(await databaseStatus(liveEnv())).toBe("ok");
    testDb.down = true;
    expect(await databaseStatus(liveEnv())).toBe("unreachable");
  });
});

describe("resetLive", () => {
  it("is safe to call with nothing open", async () => {
    await resetLive();
    await expect(resetLive()).resolves.toBeUndefined();
  });
});
