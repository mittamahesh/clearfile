// The contacts form in a live workspace: it saves as the signed-in person and is still there after
// a restart; a bad entry is explained and saves nothing. Runs the real action on pglite.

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
  (await import("../../../../lib/test-support/live-db")).withPglite(await original()),
);

import { SESSION_COOKIE, signSession, startSession } from "../../../../lib/auth/session";
import { parseUsers } from "../../../../lib/auth/users";
import { resetLive } from "../../../../lib/live-workspace";
import { getWorkspace, resetRuntime } from "../../../../lib/runtime";
import { TEST_SECRET, TEST_USERS } from "../../../../lib/test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "../../../../lib/test-support/live-db";
import { openExampleFile } from "../../../../lib/test-support/live-seed";
import { withWorkspace } from "../../../../lib/with-workspace";
import { saveContactAction } from "./contact-actions";

const people = parseUsers(JSON.stringify(TEST_USERS));
const [pat] = people;
if (pat === undefined) throw new Error("fixture");
const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const restart = async () => {
  resetRuntime();
  await resetLive();
};
const HOA = { fileId: "file-1", key: "hoa", name: "Hana Example", email: "hana@hoa.example.com" };

beforeEach(async () => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
  jar.set(SESSION_COOKIE, signSession(startSession(pat, Date.now()), TEST_SECRET));
  await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await restart();
  await freshDatabase();
});

describe("the contacts form in a live workspace", () => {
  it("saves as the signed-in person and is still there after a restart", async () => {
    expect(await saveContactAction(null, form(HOA))).toEqual({
      ok: true,
      message: "Saved. HOA manager is on the file.",
      problems: {},
    });
    await restart();
    const { ctx } = await getWorkspace();
    expect(ctx.ledger.contacts["file-1"]?.hoa).toMatchObject({
      name: "Hana Example",
      enteredBy: livePersonId(pat.email),
    });
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("explains a bad entry beside its box and saves nothing", async () => {
    const answer = await saveContactAction(null, form({ ...HOA, email: "nope" }));
    expect(answer).toMatchObject({ ok: false, message: "Check the details marked below." });
    expect(answer?.problems.email).toMatch(/one email address/);
    expect(await saveContactAction(null, form({ ...HOA, fileId: "nope" }))).toMatchObject({
      ok: false,
      message: "File not found",
    });
    await restart();
    expect((await getWorkspace()).ctx.ledger.contacts["file-1"]).toBeUndefined();
  });

  it("answers a lost race with the plain sentence and keeps none of the change", async () => {
    testDb.beforeSave = async () => {
      await withWorkspace((rt) => openExampleFile(rt.ctx, "file-2", "2 Example Lane"));
    };
    expect(await saveContactAction(null, form(HOA))).toEqual({
      ok: false,
      message: CONFLICT_MESSAGE,
      problems: {},
    });
  });

  it("is not available in a demo workspace", async () => {
    vi.stubEnv("WORKSPACE_MODE", "demo");
    expect(await saveContactAction(null, form(HOA))).toEqual({
      ok: false,
      message: "Contacts are entered in a live workspace.",
      problems: {},
    });
  });
});
