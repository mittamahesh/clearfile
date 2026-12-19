import { createPostgresUserRepository, ensureSchema, type QueryFn } from "@clearfile/db";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../auth/password";
import { type Session, startSession } from "../auth/session";
import { createThrottle } from "../auth/throttle";
import { parseUsers } from "../auth/users";
import { TEST_PASSWORD, TEST_USERS } from "../test-support/auth-fixtures";
import { PEOPLE_MESSAGES as say } from "./messages";
import {
  addPerson,
  changeOwnPassword,
  changeRole,
  listPeople,
  type PeopleDeps,
  type PeopleEvent,
  removePerson,
} from "./service";

const NOW = Date.UTC(2026, 11, 19, 9, 0, 0);
const CHEAP = { N: 16384, r: 8, p: 1 };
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
  await ensureSchema(query);
});
afterAll(() => pglite.close());
beforeEach(async () => {
  await pglite.query("delete from app_users");
});

const env = parseUsers(JSON.stringify(TEST_USERS));
const sessionOf = (email: string, role: Session["role"], name = "Someone Example"): Session => ({
  email,
  name,
  role,
  payload: startSession({ email, role, name }, NOW),
});
const max = sessionOf("max@example.test", "manager", "Max Example");
const events: PeopleEvent[] = [];
beforeEach(() => {
  events.length = 0;
});

const deps = (changes: Partial<PeopleDeps> = {}): PeopleDeps => ({
  envUsers: env,
  users: repo,
  now: () => NOW,
  hash: (password) => hashPassword(password, CHEAP),
  verify: verifyPassword,
  throttle: createThrottle(),
  record: async (event) => void events.push(event),
  newPassword: () => "temp-pass-word-1",
  ...changes,
});
/** A server whose only manager is added in the app (nobody in the environment is one). */
const noEnvManager = () => deps({ envUsers: env.filter((user) => user.role !== "manager") });
const ada = { name: "Ada Example", email: "ada@example.test", role: "processor" };
const addAda = (over: Partial<typeof ada> = {}, d = deps()) =>
  addPerson(d, max, { ...ada, ...over });

describe("addPerson", () => {
  it("adds a person, shows the temporary password once, and keeps only its hash", async () => {
    const result = await addAda({ email: " Ada@Example.TEST ", name: " Ada Example " });
    expect(result).toMatchObject({ ok: true, temporaryPassword: "temp-pass-word-1" });
    const stored = await repo.find("ada@example.test");
    expect(stored).toMatchObject({
      name: "Ada Example",
      role: "processor",
      createdBy: "max@example.test",
      createdAt: NOW,
      validFrom: NOW,
    });
    expect(await verifyPassword("temp-pass-word-1", stored?.hash ?? "")).toBe(true);
    expect(JSON.stringify(await repo.list())).not.toContain("temp-pass-word-1");
    expect(JSON.stringify(events)).not.toContain("temp-pass-word-1");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "people.added",
      keepRecord: true,
      person: { email: "ada@example.test", role: "processor" },
    });
    expect(events[0]?.after).toBe(
      "Ada Example (ada@example.test) was added as processor, added by Max Example",
    );
  });

  it("makes a different password for each person with the real generator", async () => {
    const real = { ...deps() } as PeopleDeps;
    delete real.newPassword;
    const first = await addAda({}, real);
    const second = await addAda({ email: "bo@example.test", name: "Bo Example" }, real);
    expect(first.ok && second.ok && first.temporaryPassword !== second.temporaryPassword).toBe(
      true,
    );
  });

  it("refuses everyone who is not a manager, and changes and records nothing", async () => {
    for (const role of ["processor", "closer"] as const) {
      const result = await addPerson(deps(), sessionOf("pat@example.test", role), ada);
      expect(result).toEqual({ ok: false, message: say.managersOnly });
    }
    expect(await repo.list()).toEqual([]);
    expect(events).toEqual([]);
  });

  it("refuses a bad name, a bad email and a role that cannot sign in", async () => {
    expect(await addAda({ name: "  " })).toEqual({ ok: false, message: say.badName });
    expect(await addAda({ name: "Bad\nName" })).toEqual({ ok: false, message: say.badName });
    expect(await addAda({ email: "not-an-email" })).toEqual({ ok: false, message: say.badEmail });
    expect(await addAda({ role: "client" })).toEqual({ ok: false, message: say.badRole });
    expect(await addAda({ role: "" })).toEqual({ ok: false, message: say.badRole });
    expect(await repo.list()).toEqual([]);
  });

  it("refuses an email the administrator set up, whatever its case, and one already here", async () => {
    expect(await addAda({ email: "PAT@example.test" })).toEqual({
      ok: false,
      message: say.setUpByAdmin,
    });
    expect((await addAda()).ok).toBe(true);
    expect(await addAda({ email: "ADA@example.test", name: "Other" })).toEqual({
      ok: false,
      message: say.alreadyHere,
    });
    expect(await repo.list()).toHaveLength(1);
  });

  it("takes the person out again, and says it failed, when the audit trail cannot be written", async () => {
    const failing = deps({
      record: async () => {
        throw new Error("lost the race");
      },
    });
    await expect(addAda({}, failing)).rejects.toThrow("lost the race");
    expect(await repo.find("ada@example.test")).toBeNull();
  });
});

describe("removePerson", () => {
  const withAda = async () => void (await addAda());

  it("removes a person added in the app and writes it to the trail", async () => {
    await withAda();
    events.length = 0;
    const result = await removePerson(deps(), max, "ADA@example.test");
    expect(result).toEqual({
      ok: true,
      message: "Ada Example was removed. They are signed out now.",
    });
    expect(await repo.find("ada@example.test")).toBeNull();
    expect(events[0]).toMatchObject({ action: "people.removed", keepRecord: false });
    expect(events[0]?.after).toBe(
      "Ada Example (ada@example.test) was removed, removed by Max Example",
    );
  });

  it("refuses everyone who is not a manager", async () => {
    await withAda();
    const result = await removePerson(
      deps(),
      sessionOf("cleo@example.test", "closer"),
      "ada@example.test",
    );
    expect(result).toEqual({ ok: false, message: say.managersOnly });
    expect(await repo.find("ada@example.test")).not.toBeNull();
  });

  it("refuses to remove yourself, even a person added in the app", async () => {
    await addAda({ role: "manager" });
    const ada2 = sessionOf("ada@example.test", "manager", "Ada Example");
    expect(await removePerson(deps(), ada2, "Ada@Example.test")).toEqual({
      ok: false,
      message: say.removeSelf,
    });
    expect(await repo.find("ada@example.test")).not.toBeNull();
  });

  it("refuses to remove a person the administrator set up", async () => {
    expect(await removePerson(deps(), max, "pat@example.test")).toEqual({
      ok: false,
      message: say.setUpByAdmin,
    });
  });

  it("says so when the person is not there (or was removed a moment ago)", async () => {
    expect(await removePerson(deps(), max, "nobody@example.test")).toEqual({
      ok: false,
      message: say.gone,
    });
    const racing = deps({ users: { ...repo, remove: async () => "not-found" } });
    await withAda();
    expect(await removePerson(racing, max, "ada@example.test")).toEqual({
      ok: false,
      message: say.gone,
    });
  });

  it("will not remove the last manager when nobody in the environment is one", async () => {
    await addAda({ role: "manager" });
    const result = await removePerson(noEnvManager(), max, "ada@example.test");
    expect(result).toEqual({ ok: false, message: say.lastManager });
    expect(await repo.find("ada@example.test")).not.toBeNull();
  });

  it("will remove a manager when one is also set up by the administrator", async () => {
    await addAda({ role: "manager" });
    expect((await removePerson(deps(), max, "ada@example.test")).ok).toBe(true);
  });

  it("will remove one of two managers added in the app, and then not the other", async () => {
    await addAda({ role: "manager" });
    await addAda({ role: "manager", email: "bo@example.test", name: "Bo Example" });
    const d = noEnvManager();
    expect((await removePerson(d, max, "ada@example.test")).ok).toBe(true);
    const bo = sessionOf("bo@example.test", "manager", "Bo Example");
    expect(await removePerson(d, bo, "bo@example.test")).toEqual({
      ok: false,
      message: say.removeSelf,
    });
    expect(await removePerson(d, max, "bo@example.test")).toEqual({
      ok: false,
      message: say.lastManager,
    });
  });

  it("still removes them, and says the trail could not be written, when writing it fails", async () => {
    await withAda();
    const failing = deps({
      record: async () => {
        throw new Error("lost the race");
      },
    });
    const result = await removePerson(failing, max, "ada@example.test");
    expect(result).toMatchObject({ ok: true });
    expect(result.message).toContain(say.notRecorded);
    expect(await repo.find("ada@example.test")).toBeNull();
  });
});

describe("changeRole", () => {
  it("changes the role of a person added in the app and writes it to the trail", async () => {
    await addAda();
    events.length = 0;
    expect(await changeRole(deps(), max, "ada@example.test", "closer")).toEqual({
      ok: true,
      message: "Ada Example is now a closer.",
    });
    expect(await repo.find("ada@example.test")).toMatchObject({ role: "closer" });
    expect(events[0]).toMatchObject({
      action: "people.role-changed",
      keepRecord: true,
      person: { role: "closer" },
    });
    expect(events[0]?.before).toBe("Ada Example (ada@example.test) was processor");
    expect(events[0]?.after).toBe(
      "Ada Example (ada@example.test) is now closer, changed by Max Example",
    );
  });

  it("refuses everyone who is not a manager", async () => {
    await addAda();
    const result = await changeRole(
      deps(),
      sessionOf("pat@example.test", "processor"),
      "ada@example.test",
      "manager",
    );
    expect(result).toEqual({ ok: false, message: say.managersOnly });
    expect(await repo.find("ada@example.test")).toMatchObject({ role: "processor" });
  });

  it("refuses a role that cannot sign in, your own role, and the administrator's people", async () => {
    await addAda();
    expect(await changeRole(deps(), max, "ada@example.test", "client")).toEqual({
      ok: false,
      message: say.badRole,
    });
    expect(await changeRole(deps(), max, "max@example.test", "closer")).toEqual({
      ok: false,
      message: say.roleSelf,
    });
    expect(await changeRole(deps(), max, "pat@example.test", "closer")).toEqual({
      ok: false,
      message: say.setUpByAdmin,
    });
  });

  it("says so for a person who is not there, and when nothing changes", async () => {
    expect(await changeRole(deps(), max, "nobody@example.test", "closer")).toEqual({
      ok: false,
      message: say.gone,
    });
    await addAda();
    expect(await changeRole(deps(), max, "ada@example.test", "processor")).toEqual({
      ok: true,
      message: "Ada Example is already a processor.",
    });
    expect(events).toHaveLength(1);
    const racing = deps({ users: { ...repo, setRole: async () => "not-found" } });
    expect(await changeRole(racing, max, "ada@example.test", "closer")).toEqual({
      ok: false,
      message: say.gone,
    });
  });

  it("will not demote the last manager, and will when another manager exists", async () => {
    await addAda({ role: "manager" });
    expect(await changeRole(noEnvManager(), max, "ada@example.test", "closer")).toEqual({
      ok: false,
      message: say.lastManager,
    });
    expect((await changeRole(deps(), max, "ada@example.test", "closer")).ok).toBe(true);
  });

  it("still changes it, and says the trail could not be written, when writing it fails", async () => {
    await addAda();
    const failing = deps({ record: async () => Promise.reject(new Error("x")) });
    const result = await changeRole(failing, max, "ada@example.test", "closer");
    expect(result.ok && result.message).toContain(say.notRecorded);
  });
});

describe("changeOwnPassword", () => {
  const ada = sessionOf("ada@example.test", "processor", "Ada Example");
  const input = (changes: Partial<Parameters<typeof changeOwnPassword>[2]> = {}) => ({
    current: "temp-pass-word-1",
    next: "a much longer new password",
    again: "a much longer new password",
    ...changes,
  });
  const withAda = async () => void (await addAda());

  it("changes the password after checking the current one, and moves validFrom", async () => {
    await withAda();
    events.length = 0;
    const later = NOW + 60_000;
    const result = await changeOwnPassword(deps({ now: () => later }), ada, input());
    expect(result).toMatchObject({ ok: true });
    const stored = await repo.find("ada@example.test");
    expect(stored?.validFrom).toBe(later);
    expect(await verifyPassword("a much longer new password", stored?.hash ?? "")).toBe(true);
    expect(await verifyPassword("temp-pass-word-1", stored?.hash ?? "")).toBe(false);
    expect(events[0]).toMatchObject({ action: "people.password-changed", keepRecord: false });
    expect(JSON.stringify(events)).not.toContain("longer new password");
  });

  it("refuses when the current password is wrong, and stops after five wrong tries", async () => {
    await withAda();
    const d = deps();
    for (let i = 0; i < 5; i += 1) {
      expect(await changeOwnPassword(d, ada, input({ current: "wrong password!" }))).toEqual({
        ok: false,
        message: say.currentWrong,
      });
    }
    expect(await changeOwnPassword(d, ada, input())).toEqual({
      ok: false,
      message: say.tooManyTries,
    });
    expect(
      await verifyPassword("temp-pass-word-1", (await repo.find("ada@example.test"))?.hash ?? ""),
    ).toBe(true);
  });

  it("needs at least 12 characters, no more than the limit, and the same twice", async () => {
    await withAda();
    expect(await changeOwnPassword(deps(), ada, input({ next: "short", again: "short" }))).toEqual({
      ok: false,
      message: say.passwordShort,
    });
    expect(
      await changeOwnPassword(deps(), ada, input({ next: "elevenchars", again: "elevenchars" })),
    ).toEqual({ ok: false, message: say.passwordShort });
    const long = "x".repeat(1025);
    expect(await changeOwnPassword(deps(), ada, input({ next: long, again: long }))).toEqual({
      ok: false,
      message: say.passwordLong,
    });
    expect(
      await changeOwnPassword(deps(), ada, input({ again: "something else entirely" })),
    ).toEqual({ ok: false, message: say.passwordMismatch });
    expect(
      (await changeOwnPassword(deps(), ada, input({ next: "twelve chars", again: "twelve chars" })))
        .ok,
    ).toBe(true);
  });

  it("does not count a too short new password as a wrong guess", async () => {
    await withAda();
    const d = deps();
    for (let i = 0; i < 8; i += 1)
      await changeOwnPassword(d, ada, input({ next: "short", again: "short" }));
    expect((await changeOwnPassword(d, ada, input())).ok).toBe(true);
  });

  it("refuses a new password that is the same as the current one", async () => {
    await withAda();
    const same = "temp-pass-word-1";
    expect(await changeOwnPassword(deps(), ada, input({ next: same, again: same }))).toEqual({
      ok: false,
      message: say.passwordSame,
    });
  });

  it("says the password is the administrator's for a person set up by the administrator", async () => {
    const pat = sessionOf("pat@example.test", "processor");
    expect(await changeOwnPassword(deps(), pat, input({ current: TEST_PASSWORD }))).toEqual({
      ok: false,
      message: say.passwordFromAdmin,
    });
  });

  it("says so when the person is not there, or was removed while the form was open", async () => {
    expect(await changeOwnPassword(deps(), ada, input())).toEqual({ ok: false, message: say.gone });
    await withAda();
    const racing = deps({ users: { ...repo, setPassword: async () => false } });
    expect(await changeOwnPassword(racing, ada, input())).toEqual({ ok: false, message: say.gone });
  });

  it("still changes it, and says the trail could not be written, when writing it fails", async () => {
    await withAda();
    const failing = deps({ record: async () => Promise.reject(new Error("x")) });
    const result = await changeOwnPassword(failing, ada, input());
    expect(result.ok && result.message).toContain(say.notRecorded);
  });
});

describe("listPeople", () => {
  it("lists the administrator's people first, then those added in the app, and marks you", async () => {
    await addAda();
    await addAda({ email: "bo@example.test", name: "Bo Example", role: "manager" });
    const rows = await listPeople(deps(), max);
    expect(rows.map((row) => [row.email, row.source, row.roleLabel, row.you])).toEqual([
      ["pat@example.test", "admin", "Processor", false],
      ["cleo@example.test", "admin", "Closer", false],
      ["max@example.test", "admin", "Manager", true],
      ["ada@example.test", "app", "Processor", false],
      ["bo@example.test", "app", "Manager", false],
    ]);
  });

  it("shows the administrator's entry once when the same email is also in the database", async () => {
    await repo.add({
      email: "pat@example.test",
      name: "Impostor",
      role: "manager",
      hash: "x",
      createdBy: "max@example.test",
      createdAt: NOW,
    });
    const rows = await listPeople(deps(), max);
    expect(rows.filter((row) => row.email === "pat@example.test")).toEqual([
      expect.objectContaining({ name: "Pat Example", source: "admin", role: "processor" }),
    ]);
  });
});
