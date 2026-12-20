// The live path end to end on a real Postgres engine (pglite): the sign-in list becomes the
// office's people, a server action saves, the server's memory is dropped, and everything is
// still there with an audit trail that verifies. Nothing here is mocked except the framework's
// cookie jar and the database connection itself (swapped for pglite).

import { CONFLICT_MESSAGE } from "@clearfile/db";
import { livePersonId } from "@clearfile/workflows";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => void jar.set(name, value),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@clearfile/db", async (original) =>
  (await import("./test-support/live-db")).withPglite(await original()),
);

import { closeItemAction, resetDemoAction, verifyAuditAction } from "../app/actions";
import { recordFailedSignIn, recordSignedIn, recordSignedOut } from "./auth/audit";
import { SESSION_COOKIE, signSession, startSession } from "./auth/session";
import { parseUsers } from "./auth/users";
import { resetLive } from "./live-workspace";
import { getWorkspace, resetRuntime } from "./runtime";
import { TEST_SECRET, TEST_USERS } from "./test-support/auth-fixtures";
import { bootDatabase, freshDatabase, liveEnv, testDb } from "./test-support/live-db";
import { openExampleFile } from "./test-support/live-seed";
import { withWorkspace } from "./with-workspace";
import { fileForToken, makeStatusToken } from "./workspace/status-token";

const [pat, cleo] = parseUsers(JSON.stringify(TEST_USERS));
if (pat === undefined || cleo === undefined) throw new Error("fixture");
const sessionOf = (user: typeof cleo) => ({
  email: user.email,
  name: user.name,
  role: user.role,
  payload: startSession(user, Date.now()),
});
const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const signInAs = (user: typeof cleo) =>
  void jar.set(SESSION_COOKIE, signSession(startSession(user, Date.now()), TEST_SECRET));

/** The server restarts: everything it held in memory is gone, only the database is left. */
const restart = async () => {
  resetRuntime();
  await resetLive();
};
const open = async () => (await getWorkspace()).ctx;

// The database engine boots once, here, not inside the first test. Booting is the slow part, so
// this hook has room for it; the tests keep the default timeout.
beforeAll(bootDatabase, 60_000);
beforeEach(() => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await restart();
  await freshDatabase();
});

describe("a live workspace on a real Postgres engine", () => {
  it("starts empty with the sign-in list as its people, and an action saves across a restart", async () => {
    const first = await open();
    expect(first.store.files.list("office")).toEqual([]);
    expect(first.store.users.list("office").map((u) => u.id)).toEqual(
      TEST_USERS.map((u) => livePersonId(u.email)),
    );

    await recordSignedIn(sessionOf(cleo));
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    const [item] = (await open()).store.queueItems.list("office");
    if (item === undefined) throw new Error("the seed raised nothing");

    signInAs(cleo);
    const closed = await closeItemAction(
      null,
      form({ itemId: item.id, note: "Checked by phone." }),
    );
    expect(closed).toMatchObject({ ok: true });

    await restart();
    const ctx = await open();
    expect(ctx.ledger.resolvedQueue[item.id]).toBeDefined();
    expect(ctx.store.files.list("office").map((f) => f.id)).toEqual(["file-1"]);
    expect(ctx.ledger.inbox).toEqual({});
    const events = ctx.store.audit.list("office");
    const cleoId = livePersonId(cleo.email);
    expect(events.find((e) => e.action === "auth.signed-in")?.actorId).toBe(cleoId);
    expect(events.at(-1)?.actorId).toBe(cleoId);
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("verifies the audit trail through its own action, from the saved copy", async () => {
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    signInAs(cleo);
    await restart();
    const result = await verifyAuditAction();
    expect(result).toMatchObject({ ok: true });
    expect(result?.message).toContain("The audit chain is intact");
  });

  it("answers a lost race with the plain sentence and saves none of the action", async () => {
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    const [item] = (await open()).store.queueItems.list("office");
    if (item === undefined) throw new Error("the seed raised nothing");
    signInAs(cleo);
    testDb.beforeSave = async () => {
      await withWorkspace((rt) => openExampleFile(rt.ctx, "file-2", "2 Example Lane"));
    };
    const result = await closeItemAction(null, form({ itemId: item.id, note: "Checked." }));
    expect(result).toEqual({ ok: false, message: CONFLICT_MESSAGE });
    await restart();
    const ctx = await open();
    expect(ctx.ledger.resolvedQueue[item.id]).toBeUndefined();
    expect(ctx.store.files.list("office").map((f) => f.id)).toEqual(["file-1", "file-2"]);
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("writes the sign-in audit entries through the same path, retrying a lost race, and the chain verifies", async () => {
    await recordSignedIn(sessionOf(pat));
    testDb.beforeSave = async () => {
      await recordSignedIn(sessionOf(cleo));
    };
    await recordSignedOut(sessionOf(pat));
    await recordFailedSignIn("abcdef0123456789abcdef", "wrong", Date.now());
    await restart();
    const ctx = await open();
    const entries = ctx.store.audit.list("office").map((e) => [e.action, e.after]);
    expect(entries).toEqual([
      ["auth.signed-in", `signed in: ${pat.email}`],
      ["auth.signed-in", `signed in: ${cleo.email}`],
      ["auth.signed-out", `signed out: ${pat.email}`],
      ["auth.sign-in-failed", "sign-in failed: email abcdef0123456789"],
    ]);
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("does not offer the demo's start-over, which would otherwise look like it wiped real work", async () => {
    signInAs(cleo);
    const result = await resetDemoAction();
    expect(result).toEqual({
      ok: false,
      message: "There is no demo to start over in a live workspace.",
    });
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    await resetDemoAction();
    expect((await open()).store.files.list("office")).toHaveLength(1);
  });
});

describe("a client status link in a live workspace", () => {
  it("makes its read-only link user on the request's own copy, which is never saved, so nothing is left behind", async () => {
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    const token = makeStatusToken("file-1", "2027-02-12", { CLEARFILE_LINK_SECRET: "synthetic" });
    const copy = await getWorkspace();
    expect(
      fileForToken(copy.ctx, token, "2026-12-19", { CLEARFILE_LINK_SECRET: "synthetic" }),
    ).toBe("file-1");
    expect(copy.ctx.store.users.get("office", "user-client-file-1")).toBeDefined();
    await restart();
    const ctx = await open();
    expect(ctx.store.users.get("office", "user-client-file-1")).toBeUndefined();
    expect(ctx.store.users.list("office")).toHaveLength(TEST_USERS.length);
  });
});
