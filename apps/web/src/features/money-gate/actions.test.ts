import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
const revalidated: Array<[string, string | undefined]> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (store.has(name) ? { value: store.get(name) } : undefined),
    set: (name: string, value: string) => void store.set(name, value),
  }),
}));
// A lost race can only happen in a live workspace; here it is made to happen on demand, and every
// other call is the real helper.
const race = { lost: false };
vi.mock("../../lib/with-workspace", async (original) => {
  const real = await original<typeof import("../../lib/with-workspace")>();
  return {
    ...real,
    withWorkspace: (fn: never, options: { onConflict?: (message: string) => unknown }) =>
      race.lost && options.onConflict
        ? options.onConflict("Someone else changed this file a moment ago. Reload and try again.")
        : real.withWorkspace(fn, options as never),
  };
});
vi.mock("next/cache", () => ({
  revalidatePath: (path: string, type?: string) => void revalidated.push([path, type]),
}));

import { ACTOR_COOKIE } from "../../lib/acting-user";
import { resetRuntime } from "../../lib/runtime";
import {
  addCreditAction,
  approveAction,
  authoriseAction,
  recordCallAction,
  requestAction,
  signOffAction,
  switchActorAction,
  verifyAction,
} from "./actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const as = (role: string) => void store.set(ACTOR_COOKIE, role);

beforeEach(() => {
  race.lost = false;
  resetRuntime();
  store.clear();
  revalidated.length = 0;
});

describe("the money gate actions", () => {
  it("run the whole story as the person the cookie names, and refresh the screens", async () => {
    const fileId = "123-maple-st";
    const call = await recordCallAction(null, form({ fileId, phone: "555-010-0142", note: "ok" }));
    expect(call).toMatchObject({ ok: true });
    expect(revalidated).toContainEqual(["/money", undefined]);
    expect(revalidated).toContainEqual(["/files/[id]/settlement", "page"]);
    expect((await verifyAction(null, form({ fileId }))).ok).toBe(true);
    as("processor");
    expect((await requestAction(null, form({ fileId }))).ok).toBe(true);
    expect(await approveAction(null, form({ fileId }))).toMatchObject({ ok: false });
    as("closer");
    expect((await approveAction(null, form({ fileId }))).ok).toBe(true);
    as("manager");
    expect((await approveAction(null, form({ fileId }))).ok).toBe(true);
    expect((await authoriseAction(null, form({ fileId }))).message).toBe(
      "Release authorised. Funds are sent by the bank portal.",
    );
  });

  it("add the credit on 48 Oak Ave", async () => {
    expect((await addCreditAction(null, form({ fileId: "file-48-oak" }))).message).toContain(
      "$6.00",
    );
  });

  it("sign off 48 Oak Ave only for a closer, once the credit is in", async () => {
    const fileId = "file-48-oak";
    expect((await signOffAction(null, form({ fileId }))).ok).toBe(false);
    await addCreditAction(null, form({ fileId }));
    as("processor");
    expect((await signOffAction(null, form({ fileId }))).message).toBe(
      "A processor cannot sign off a settlement",
    );
    as("closer");
    expect((await signOffAction(null, form({ fileId }))).ok).toBe(true);
    expect(revalidated).toContainEqual(["/files/[id]/settlement", "page"]);
  });

  it("say so when the file is unknown, and read a missing or odd field as empty", async () => {
    expect(await verifyAction(null, form({ fileId: "nope" }))).toMatchObject({ ok: false });
    expect(await verifyAction(null, new FormData())).toMatchObject({ ok: false });
    expect((await recordCallAction(null, form({ fileId: "123-maple-st" }))).message).toBe(
      "Enter the number you dialled.",
    );
  });
});

describe("a lost race", () => {
  it("is answered as a refusal with the plain sentence, and the screens are still refreshed", async () => {
    race.lost = true;
    expect(await verifyAction(null, form({ fileId: "123-maple-st" }))).toEqual({
      ok: false,
      tone: "error",
      message: "Someone else changed this file a moment ago. Reload and try again.",
    });
    expect(revalidated).toContainEqual(["/money", undefined]);
  });
});

describe("switching the person", () => {
  it("is remembered in a cookie, and anything odd means the closer", async () => {
    await switchActorAction(form({ role: "manager" }));
    expect(store.get(ACTOR_COOKIE)).toBe("manager");
    await switchActorAction(form({ role: "client" }));
    expect(store.get(ACTOR_COOKIE)).toBe("closer");
  });
});
