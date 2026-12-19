// Money actions are off in a live workspace (docs/deploy-vercel.md). The money-gate folder is
// money code and is not edited for this: every one of its actions reaches the workspace through
// getRuntime(), which refuses in live mode. This checks that refusal from the outside.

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

import {
  addCreditAction,
  approveAction,
  authoriseAction,
  recordCallAction,
  requestAction,
  signOffAction,
  switchActorAction,
  verifyAction,
} from "../features/money-gate/actions";
import { SESSION_COOKIE, signSession, startSession } from "./auth/session";
import { parseUsers } from "./auth/users";
import { MONEY_OFF_MESSAGE } from "./live-mode";
import { resetLive } from "./live-workspace";
import { getWorkspace, resetRuntime } from "./runtime";
import { TEST_SECRET, TEST_USERS } from "./test-support/auth-fixtures";
import { freshDatabase, liveEnv } from "./test-support/live-db";
import { openExampleFile } from "./test-support/live-seed";
import { withWorkspace } from "./with-workspace";

const [, cleo] = parseUsers(JSON.stringify(TEST_USERS));
if (cleo === undefined) throw new Error("fixture");
const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
  jar.set(SESSION_COOKIE, signSession(startSession(cleo, Date.now()), TEST_SECRET));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetRuntime();
  await resetLive();
  await freshDatabase();
});

describe("money actions in a live workspace", () => {
  it("refuse every one, with the plain sentence, and change nothing", async () => {
    await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
    const before = JSON.stringify((await getWorkspace()).ctx.store.audit.list("office"));
    const actions = [
      recordCallAction,
      verifyAction,
      requestAction,
      approveAction,
      authoriseAction,
      addCreditAction,
      signOffAction,
    ];
    for (const action of actions) {
      await expect(action(null, form({ fileId: "file-1", phone: "555-0100" }))).rejects.toThrow(
        MONEY_OFF_MESSAGE,
      );
    }
    resetRuntime();
    expect(JSON.stringify((await getWorkspace()).ctx.store.audit.list("office"))).toBe(before);
  });

  it("turns away someone who is not signed in before anything else", async () => {
    jar.clear();
    await expect(recordCallAction(null, form({ fileId: "file-1" }))).rejects.toThrow(
      "redirect:/login",
    );
  });

  it("leaves the act-as switch off, as it is whenever sign-in is on", async () => {
    await expect(switchActorAction(form({ role: "manager" }))).rejects.toThrow(
      "Switching who you act as is turned off",
    );
  });
});
