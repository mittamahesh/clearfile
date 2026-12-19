// The People section end to end on a real Postgres engine (pglite): a manager adds a person, the
// person signs in with the temporary password, a manager removes them, and the removed person's
// existing session stops working at once. Nothing is mocked except the framework's cookie jar,
// redirects and cache, and the database connection itself (swapped for pglite).

import { CONFLICT_MESSAGE, WorkspaceConflictError } from "@clearfile/db";
import { livePersonId } from "@clearfile/workflows";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { jar, sent } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  sent: new Map<string, string>(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
  headers: async () => ({ get: (name: string) => sent.get(name) ?? null }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@clearfile/db", async (original) =>
  (await import("../../../lib/test-support/live-db")).withPglite(await original()),
);

import { currentSession, requireSession } from "../../../lib/auth/current";
import { resetLoginThrottle } from "../../../lib/auth/login";
import {
  SESSION_COOKIE,
  signSession,
  startSession,
  verifySession,
} from "../../../lib/auth/session";
import { liveUsers, resetDb } from "../../../lib/live-db";
import { resetLive } from "../../../lib/live-workspace";
import { PEOPLE_MESSAGES as say } from "../../../lib/people/messages";
import { getWorkspace, resetRuntime } from "../../../lib/runtime";
import { TEST_SECRET } from "../../../lib/test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "../../../lib/test-support/live-db";
import { proxy } from "../../../proxy";
import { loginAction } from "../../login/actions";
import {
  addPersonAction,
  changePasswordAction,
  changeRoleAction,
  removePersonAction,
} from "./people-actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const signInAs = (email: string, role: "processor" | "closer" | "manager", name = "Someone") =>
  void jar.set(
    SESSION_COOKIE,
    signSession(startSession({ email, role, name }, Date.now()), TEST_SECRET),
  );
const asMax = () => signInAs("max@example.test", "manager", "Max Example");
const ADA = { name: "Ada Example", email: "ada@example.test", role: "closer" };
const addAda = async () => {
  asMax();
  const result = await addPersonAction(null, form(ADA));
  if (!result?.ok || result.temporaryPassword === undefined) throw new Error("fixture");
  return result.temporaryPassword;
};
const signInWith = (email: string, password: string) =>
  loginAction(null, form({ email, password }));
const callProxy = (cookie: string | undefined) =>
  proxy(
    new NextRequest("http://localhost:3104/settings", {
      headers: { accept: "text/html", ...(cookie === undefined ? {} : { cookie }) },
    }),
  );
const office = async () => (await getWorkspace()).ctx;

beforeEach(() => {
  jar.clear();
  sent.clear();
  resetLoginThrottle();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetRuntime();
  await resetLive();
  await resetDb();
  await freshDatabase();
});

describe("adding a person", () => {
  it("lets a manager add a person, shows the temporary password once, and never stores it", async () => {
    asMax();
    const result = await addPersonAction(null, form(ADA));
    expect(result).toMatchObject({ ok: true });
    const password = result?.ok ? result.temporaryPassword : undefined;
    expect(password).toMatch(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/);

    const stored = await (await liveUsers(liveEnv())).find(ADA.email);
    expect(stored).toMatchObject({
      name: "Ada Example",
      role: "closer",
      createdBy: "max@example.test",
    });
    expect(stored?.hash).toMatch(/^scrypt\$/);
    const dump =
      JSON.stringify((await testDb.pglite.query("select * from app_users")).rows) +
      JSON.stringify((await testDb.pglite.query("select data from workspace_snapshots")).rows);
    expect(dump).not.toContain(password);
  });

  it("writes 'added by' to the office's audit trail and puts the person in the office", async () => {
    await addAda();
    const ctx = await office();
    const entry = ctx.store.audit.list("office").find((event) => event.action === "people.added");
    expect(entry).toMatchObject({
      actorId: livePersonId("max@example.test"),
      subject: { type: "person", id: livePersonId(ADA.email) },
    });
    expect(entry?.after).toBe(
      "Ada Example (ada@example.test) was added as closer, added by Max Example",
    );
    expect(ctx.store.users.get("office", livePersonId(ADA.email))).toMatchObject({
      name: "Ada Example",
      role: "closer",
    });
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("lets the new person sign in with the temporary password, and not with a wrong one", async () => {
    const password = await addAda();
    jar.clear();
    expect((await signInWith(ADA.email, "not the password"))?.message).toBe(
      "That email and password did not match.",
    );
    await expect(signInWith("ADA@example.test", password)).rejects.toThrow("redirect:/");
    const payload = verifySession(jar.get(SESSION_COOKIE), TEST_SECRET, Date.now());
    expect(payload).toMatchObject({ email: ADA.email, role: "closer" });
    expect(await currentSession()).toMatchObject({
      email: ADA.email,
      name: "Ada Example",
      role: "closer",
    });
  });

  it("refuses an email the administrator set up and one that is already here", async () => {
    asMax();
    expect(await addPersonAction(null, form({ ...ADA, email: "pat@example.test" }))).toEqual({
      ok: false,
      message: say.setUpByAdmin,
    });
    await addAda();
    expect(await addPersonAction(null, form(ADA))).toEqual({ ok: false, message: say.alreadyHere });
  });
});

describe("a person who is not a manager", () => {
  it("is refused every People action, and nothing changes", async () => {
    await addAda();
    signInAs("pat@example.test", "processor", "Pat Example");
    expect(await addPersonAction(null, form({ ...ADA, email: "bo@example.test" }))).toEqual({
      ok: false,
      message: say.managersOnly,
    });
    expect(await removePersonAction(null, form({ email: ADA.email }))).toEqual({
      ok: false,
      message: say.managersOnly,
    });
    expect(await changeRoleAction(null, form({ email: ADA.email, role: "manager" }))).toEqual({
      ok: false,
      message: say.managersOnly,
    });
    expect((await (await liveUsers(liveEnv())).list()).map((p) => [p.email, p.role])).toEqual([
      [ADA.email, "closer"],
    ]);
  });

  it("is refused even when the cookie they hold says manager: the current list decides", async () => {
    signInAs("pat@example.test", "manager", "Pat Example");
    expect(await addPersonAction(null, form(ADA))).toEqual({
      ok: false,
      message: say.managersOnly,
    });
    expect(await (await liveUsers(liveEnv())).list()).toEqual([]);
  });

  it("is refused after being demoted, on the very next action, with the same cookie", async () => {
    await addAda();
    await (await liveUsers(liveEnv())).setRole(ADA.email, "manager", 0);
    signInAs(ADA.email, "manager", "Ada Example");
    expect((await addPersonAction(null, form({ ...ADA, email: "bo@example.test" })))?.ok).toBe(
      true,
    );
    await (await liveUsers(liveEnv())).setRole(ADA.email, "closer", 1);
    expect(await addPersonAction(null, form({ ...ADA, email: "cy@example.test" }))).toEqual({
      ok: false,
      message: say.managersOnly,
    });
  });
});

describe("removing a person", () => {
  it("rejects the removed person's existing session on the very next request", async () => {
    const password = await addAda();
    jar.clear();
    await expect(signInWith(ADA.email, password)).rejects.toThrow("redirect:/");
    const cookie = jar.get(SESSION_COOKIE) ?? "";
    expect(await currentSession()).not.toBeNull();
    expect((await callProxy(`${SESSION_COOKIE}=${cookie}`)).headers.get("x-middleware-next")).toBe(
      "1",
    );

    asMax();
    const removed = await removePersonAction(null, form({ email: ADA.email }));
    expect(removed).toEqual({
      ok: true,
      message: "Ada Example was removed. They are signed out now.",
    });

    // The same cookie, unchanged, is now worth nothing: the proxy, the page and the actions agree.
    jar.set(SESSION_COOKIE, cookie);
    expect(await currentSession()).toBeNull();
    await expect(requireSession()).rejects.toThrow("redirect:/login");
    const turnedAway = await callProxy(`${SESSION_COOKIE}=${cookie}`);
    expect(turnedAway.status).toBe(307);
    expect(turnedAway.headers.get("location")).toContain("/login");
    await expect(addPersonAction(null, form(ADA))).rejects.toThrow("redirect:/login");
    expect((await signInWith(ADA.email, password))?.message).toBe(
      "That email and password did not match.",
    );
  });

  it("does not give an old cookie back when the same person is added again", async () => {
    const first = await addAda();
    jar.clear();
    await expect(signInWith(ADA.email, first)).rejects.toThrow("redirect:/");
    const oldCookie = jar.get(SESSION_COOKIE) ?? "";
    asMax();
    await removePersonAction(null, form({ email: ADA.email }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await addAda();
    jar.set(SESSION_COOKIE, oldCookie);
    expect(await currentSession()).toBeNull();
    jar.clear();
    await expect(signInWith(ADA.email, second)).rejects.toThrow("redirect:/");
    expect(await currentSession()).not.toBeNull();
  });

  it("writes 'removed by' to the audit trail and keeps the person's name there", async () => {
    await addAda();
    await removePersonAction(null, form({ email: ADA.email }));
    const ctx = await office();
    const entry = ctx.store.audit.list("office").find((event) => event.action === "people.removed");
    expect(entry?.after).toBe("Ada Example (ada@example.test) was removed, removed by Max Example");
    expect(ctx.store.users.get("office", livePersonId(ADA.email))?.name).toBe("Ada Example");
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("refuses to remove yourself and the people the administrator set up", async () => {
    asMax();
    expect(await removePersonAction(null, form({ email: "max@example.test" }))).toEqual({
      ok: false,
      message: say.removeSelf,
    });
    expect(await removePersonAction(null, form({ email: "pat@example.test" }))).toEqual({
      ok: false,
      message: say.setUpByAdmin,
    });
  });

  it("refuses to remove a person added in the app who is you, even when you are a manager there", async () => {
    await addAda();
    await (await liveUsers(liveEnv())).setRole(ADA.email, "manager", 0);
    signInAs(ADA.email, "manager", "Ada Example");
    expect(await removePersonAction(null, form({ email: ADA.email }))).toEqual({
      ok: false,
      message: say.removeSelf,
    });
  });
});

describe("changing a role", () => {
  it("applies at once: the same cookie now has the new role", async () => {
    const password = await addAda();
    jar.clear();
    await expect(signInWith(ADA.email, password)).rejects.toThrow();
    expect((await currentSession())?.role).toBe("closer");
    const cookie = jar.get(SESSION_COOKIE) ?? "";
    asMax();
    expect(
      await changeRoleAction(null, form({ email: ADA.email, role: "processor" })),
    ).toMatchObject({ ok: true });
    jar.set(SESSION_COOKIE, cookie);
    expect((await currentSession())?.role).toBe("processor");
    const ctx = await office();
    const entry = ctx.store.audit
      .list("office")
      .find((event) => event.action === "people.role-changed");
    expect(entry?.after).toBe(
      "Ada Example (ada@example.test) is now processor, changed by Max Example",
    );
    expect(ctx.store.users.get("office", livePersonId(ADA.email))?.role).toBe("processor");
  });
});

describe("changing your own password", () => {
  const change = (values: Record<string, string>) =>
    changePasswordAction(null, form({ again: values.next ?? "", ...values }));

  it("needs the current password, then signs out every other session and starts a new one here", async () => {
    const password = await addAda();
    jar.clear();
    await expect(signInWith(ADA.email, password)).rejects.toThrow();
    const oldCookie = jar.get(SESSION_COOKIE) ?? "";

    expect(await change({ current: "wrong wrong wrong", next: "a brand new password" })).toEqual({
      ok: false,
      message: say.currentWrong,
    });
    expect(jar.get(SESSION_COOKIE)).toBe(oldCookie);

    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await change({ current: password, next: "a brand new password" })).toMatchObject({
      ok: true,
    });
    const newCookie = jar.get(SESSION_COOKIE) ?? "";
    expect(newCookie).not.toBe(oldCookie);
    expect(await currentSession()).toMatchObject({ email: ADA.email });

    jar.set(SESSION_COOKIE, oldCookie);
    expect(await currentSession()).toBeNull();
    jar.clear();
    expect((await signInWith(ADA.email, password))?.message).toBe(
      "That email and password did not match.",
    );
    await expect(signInWith(ADA.email, "a brand new password")).rejects.toThrow("redirect:/");
  });

  it("is not for a person the administrator set up", async () => {
    signInAs("max@example.test", "manager", "Max Example");
    expect(
      await change({ current: "synthetic test password 1", next: "a brand new password" }),
    ).toEqual({
      ok: false,
      message: say.passwordFromAdmin,
    });
  });

  it("writes a line to the audit trail without any password in it", async () => {
    const password = await addAda();
    jar.clear();
    await expect(signInWith(ADA.email, password)).rejects.toThrow();
    await change({ current: password, next: "a brand new password" });
    const ctx = await office();
    const entries = JSON.stringify(ctx.store.audit.list("office"));
    expect(entries).toContain("people.password-changed");
    expect(entries).not.toMatch(/a brand new password|temp/);
  });
});

describe("where there is nothing to manage", () => {
  it("refuses in the demo, where nobody is added, and with sign-in off", async () => {
    vi.stubEnv("WORKSPACE_MODE", undefined);
    asMax();
    expect(await addPersonAction(null, form(ADA))).toEqual({ ok: false, message: say.notLive });
    vi.stubEnv("AUTH_MODE", undefined);
    expect(await removePersonAction(null, form({ email: ADA.email }))).toEqual({
      ok: false,
      message: say.notLive,
    });
  });

  it("says the database could not be reached, in plain words and none of the driver's, and a lost race in its own", async () => {
    await addAda();
    asMax();
    testDb.down = true;
    const result = await addPersonAction(null, form({ ...ADA, email: "bo@example.test" }));
    expect(result).toMatchObject({ ok: false });
    expect(result?.message).not.toMatch(/ECONNREFUSED|synthetic/);
  });

  it("says a lost race in its own plain sentence", async () => {
    asMax();
    const spy = vi
      .spyOn(await import("../../../lib/people/service"), "addPerson")
      .mockRejectedValue(new WorkspaceConflictError());
    expect(await addPersonAction(null, form(ADA))).toEqual({
      ok: false,
      message: CONFLICT_MESSAGE,
    });
    spy.mockRestore();
  });

  it("lets an unexpected failure fail loudly instead of showing it as a refusal", async () => {
    asMax();
    const spy = vi
      .spyOn(await import("../../../lib/people/service"), "addPerson")
      .mockRejectedValue(new Error("bug"));
    await expect(addPersonAction(null, form(ADA))).rejects.toThrow("bug");
    spy.mockRestore();
  });
});
