import { CONFLICT_MESSAGE, WorkspaceConflictError } from "@clearfile/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveUnavailableError } from "./live-mode";
import { openLive, resetLive } from "./live-workspace";
import { getWorkspace, resetRuntime } from "./runtime";
import { freshDatabase, liveEnv, testDb } from "./test-support/live-db";
import { openExampleFile } from "./test-support/live-seed";
import { withWorkspace } from "./with-workspace";

vi.mock("@clearfile/db", async (original) =>
  (await import("./test-support/live-db")).withPglite(await original()),
);

const fileIds = async () => (await openLive()).rt.ctx.store.files.list("office").map((f) => f.id);
const add = (id: string) => (rt: Awaited<ReturnType<typeof getWorkspace>>) =>
  openExampleFile(rt.ctx, id, `${id} Example Lane`);

beforeEach(() => {
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetRuntime();
  await resetLive();
  await freshDatabase();
});

describe("withWorkspace in the demo", () => {
  beforeEach(() => vi.stubEnv("WORKSPACE_MODE", ""));

  it("runs the change on the one shared workspace and has nothing to save", async () => {
    const result = await withWorkspace(async (rt) => {
      expect(rt).toBe(await getWorkspace());
      return "done";
    });
    expect(result).toBe("done");
  });

  it("does not retry and does not look for a database", async () => {
    let runs = 0;
    await withWorkspace(
      () => {
        runs += 1;
      },
      { retries: 3 },
    );
    expect(runs).toBe(1);
  });
});

describe("withWorkspace in a live workspace", () => {
  it("saves what the change did, so a later request sees it", async () => {
    expect(await fileIds()).toEqual([]);
    const result = await withWorkspace((rt) => {
      add("file-1")(rt);
      return "saved";
    });
    expect(result).toBe("saved");
    await resetLive();
    expect(await fileIds()).toEqual(["file-1"]);
  });

  it("starts from an empty office, with nothing from the demo", async () => {
    await withWorkspace((rt) => {
      expect(rt.ctx.store.files.list("office")).toEqual([]);
      expect(rt.ctx.ledger.inbox).toEqual({});
      expect(rt.workspace).toBe("live");
    });
  });

  it("saves nothing when the change throws, and the error goes on", async () => {
    await expect(
      withWorkspace((rt) => {
        add("file-lost")(rt);
        throw new Error("the AI service fell over");
      }),
    ).rejects.toThrow("the AI service fell over");
    expect(await fileIds()).toEqual([]);
  });

  it("answers a lost race with the plain sentence, and keeps none of this change", async () => {
    await withWorkspace(add("file-first"));
    testDb.beforeSave = async () => {
      await withWorkspace(add("file-rival"));
    };
    const result = await withWorkspace(
      (rt) => {
        add("file-mine")(rt);
        return { ok: true, message: "done" };
      },
      { onConflict: (message) => ({ ok: false, message }) },
    );
    expect(result).toEqual({ ok: false, message: CONFLICT_MESSAGE });
    expect(CONFLICT_MESSAGE).toBe(
      "Someone else changed this file a moment ago. Reload and try again.",
    );
    await resetLive();
    expect(await fileIds()).toEqual(["file-first", "file-rival"]);
  });

  it("throws the conflict when nobody said how to answer it, never a half-saved state", async () => {
    await withWorkspace(add("file-base"));
    testDb.beforeSave = async () => {
      await withWorkspace(add("file-rival"));
    };
    await expect(withWorkspace(add("file-mine"))).rejects.toBeInstanceOf(WorkspaceConflictError);
    await resetLive();
    expect(await fileIds()).toEqual(["file-base", "file-rival"]);
  });

  it("runs the change again on the newer state when it may retry, so both changes are kept", async () => {
    await withWorkspace(add("file-base"));
    testDb.beforeSave = async () => {
      await withWorkspace(add("file-rival"));
    };
    let runs = 0;
    await withWorkspace(
      (rt) => {
        runs += 1;
        add("file-mine")(rt);
      },
      { retries: 2 },
    );
    expect(runs).toBe(2);
    await resetLive();
    expect(await fileIds()).toEqual(["file-base", "file-rival", "file-mine"]);
  });

  it("gives up after the retries it was allowed, answers the conflict, and keeps none of its changes", async () => {
    await withWorkspace(add("file-base"));
    let runs = 0;
    const result = await withWorkspace(
      (rt) => {
        runs += 1;
        const rival = `file-rival-${runs}`;
        // Someone else gets in first on every try.
        testDb.beforeSave = async () => {
          await withWorkspace(add(rival));
        };
        add("file-mine")(rt);
        return "mine";
      },
      { retries: 1, onConflict: () => "refused" },
    );
    expect(result).toBe("refused");
    expect(runs).toBe(2);
    await resetLive();
    expect(await fileIds()).toEqual(["file-base", "file-rival-1", "file-rival-2"]);
  });

  it("says the database could not be reached, in plain words and with nothing of the driver", async () => {
    testDb.down = true;
    const error = await withWorkspace(() => "never").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LiveUnavailableError);
    const text = String((error as Error).message);
    expect(text).toBe(
      "The workspace database could not be reached. Nothing was changed. Try again in a moment.",
    );
    expect(text).not.toContain("ECONNREFUSED");
    expect(text).not.toContain("synthetic");
  });

  it("hands the plain sentence to whoever said how to answer it, instead of throwing", async () => {
    testDb.down = true;
    const result = await withWorkspace(() => ({ ok: true, message: "never" }), {
      onUnavailable: (message) => ({ ok: false, message }),
    });
    expect(result).toEqual({
      ok: false,
      message:
        "The workspace database could not be reached. Nothing was changed. Try again in a moment.",
    });
  });

  it("still throws any other error, even when an answer for an unreachable database was given", async () => {
    await expect(
      withWorkspace(
        () => {
          throw new Error("the AI service fell over");
        },
        { onUnavailable: () => "down" },
      ),
    ).rejects.toThrow("the AI service fell over");
  });
});
