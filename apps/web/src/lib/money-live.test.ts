// The money actions in a live workspace: each saves what it changed with the same helper as every
// other action, as the signed-in person, and a lost race keeps none of it. The money-gate folder
// has its own tests; this runs its real actions on a real Postgres engine (pglite).

import { CONFLICT_MESSAGE } from "@clearfile/db";
import { livePersonId } from "@clearfile/workflows";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { recordCallAction } from "../features/money-gate/actions";
import { SESSION_COOKIE, signSession, startSession } from "./auth/session";
import { parseUsers } from "./auth/users";
import { resetLive } from "./live-workspace";
import { getWorkspace, resetRuntime } from "./runtime";
import { TEST_SECRET, TEST_USERS } from "./test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "./test-support/live-db";
import { openExampleFile } from "./test-support/live-seed";
import { withWorkspace } from "./with-workspace";

const people = parseUsers(JSON.stringify(TEST_USERS));
const cleo = people[1];
if (cleo === undefined) throw new Error("fixture");
const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const restart = async () => {
  resetRuntime();
  await resetLive();
};
const calls = async () =>
  (await getWorkspace()).ctx.store.audit
    .list("office")
    .filter((event) => event.action === "money.call-back-recorded");

beforeEach(async () => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
  jar.set(SESSION_COOKIE, signSession(startSession(cleo, Date.now()), TEST_SECRET));
  await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await restart();
  await freshDatabase();
});

describe("a money action in a live workspace", () => {
  it("is saved as the signed-in person, and is still there after a restart", async () => {
    const result = await recordCallAction(
      null,
      form({ fileId: "file-1", phone: "555-010-0100", note: "Spoke to the payoff desk." }),
    );
    expect(result).toMatchObject({ tone: expect.stringMatching(/success|warning/) });
    await restart();
    const [call] = await calls();
    expect(call?.actorId).toBe(livePersonId(cleo.email));
    const ctx = (await getWorkspace()).ctx;
    expect(ctx.ledger.instructions["file-1"]?.callBack?.verifiedBy).toBe(livePersonId(cleo.email));
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("saves nothing when it refuses", async () => {
    const before = (await getWorkspace()).ctx.store.audit.list("office").length;
    expect(await recordCallAction(null, form({ fileId: "nope", phone: "555" }))).toMatchObject({
      ok: false,
      message: "That file could not be found.",
    });
    await restart();
    expect((await getWorkspace()).ctx.store.audit.list("office")).toHaveLength(before);
  });

  it("answers a lost race with the plain sentence and keeps none of the change", async () => {
    testDb.beforeSave = async () => {
      await withWorkspace((rt) => openExampleFile(rt.ctx, "file-2", "2 Example Lane"));
    };
    const result = await recordCallAction(null, form({ fileId: "file-1", phone: "555-010-0100" }));
    expect(result).toEqual({ ok: false, tone: "error", message: CONFLICT_MESSAGE });
    await restart();
    expect(await calls()).toEqual([]);
    expect((await getWorkspace()).ctx.store.files.list("office")).toHaveLength(2);
  });
});
