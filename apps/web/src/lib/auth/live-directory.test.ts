import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@clearfile/db", async (original) =>
  (await import("../test-support/live-db")).withPglite(await original()),
);

import { resetDb } from "../live-db";
import { TEST_USERS } from "../test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "../test-support/live-db";
import { addSavedPerson } from "../test-support/saved-people";
import { readAuthConfig } from "./config";
import { sessionLookup, signInLookup, toAuthUser } from "./live-directory";

const config = () => {
  const found = readAuthConfig(process.env);
  if (found.mode !== "password") throw new Error("fixture");
  return found;
};
const tableExists = async (): Promise<boolean> => {
  const { rows } = await testDb.pglite.query("select to_regclass('app_users') as found");
  return (rows[0] as { found: unknown }).found !== null;
};
const stored = (changes: Record<string, unknown> = {}) => ({
  email: "saved@example.test",
  name: "Saved Example",
  role: "closer" as const,
  hash: TEST_USERS[0].hash,
  createdBy: "max@example.test",
  createdAt: 1_000,
  validFrom: 2_000,
  ...changes,
});

beforeEach(() => {
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await resetDb();
  await freshDatabase();
});

describe("toAuthUser", () => {
  it("is the person, with the moment older sessions stop counting", () => {
    expect(toAuthUser(stored())).toMatchObject({
      email: "saved@example.test",
      role: "closer",
      validFrom: 2_000,
    });
  });
  it("is nobody for a row with a hash this code would not make, or a role it does not know", () => {
    expect(toAuthUser(stored({ hash: "plain-password" }))).toBeUndefined();
    expect(toAuthUser(stored({ role: "client" }))).toBeUndefined();
  });
});

describe("sessionLookup, in a live workspace", () => {
  it("finds a person from the environment without asking the database", async () => {
    expect((await sessionLookup(config())("pat@example.test"))?.name).toBe("Pat Example");
    expect(await tableExists()).toBe(false);
  });

  it("finds a person added in the app, and stops finding them once they are removed", async () => {
    await addSavedPerson("saved@example.test", { createdAt: 5_000 });
    const found = await sessionLookup(config())("SAVED@example.test");
    expect(found).toMatchObject({ email: "saved@example.test", role: "closer", validFrom: 5_000 });
    await testDb.pglite.query("delete from app_users");
    expect(await sessionLookup(config())("saved@example.test")).toBeUndefined();
  });

  it("knows nobody else", async () => {
    expect(await sessionLookup(config())("nobody@example.test")).toBeUndefined();
  });

  it("fails closed when the database cannot be reached, but still knows the environment's people", async () => {
    await addSavedPerson("saved@example.test");
    testDb.down = true;
    expect(await sessionLookup(config())("saved@example.test")).toBeUndefined();
    expect((await sessionLookup(config())("max@example.test"))?.role).toBe("manager");
  });
});

describe("signInLookup, in a live workspace", () => {
  it("asks the database even for a person in the environment, and the environment wins", async () => {
    await addSavedPerson("pat@example.test", { name: "Impostor", role: "manager" });
    const found = await signInLookup(config())("pat@example.test");
    expect(found).toMatchObject({ name: "Pat Example", role: "processor" });
    expect(found?.validFrom).toBeUndefined();
    expect(await tableExists()).toBe(true);
  });

  it("finds a person added in the app", async () => {
    await addSavedPerson("saved@example.test");
    expect((await signInLookup(config())("saved@example.test"))?.name).toBe("Saved Example");
  });
});

describe("in the demo", () => {
  it("uses the environment's list only and never touches a database", async () => {
    vi.stubEnv("WORKSPACE_MODE", undefined);
    expect((await sessionLookup(config())("pat@example.test"))?.name).toBe("Pat Example");
    expect(await sessionLookup(config())("saved@example.test")).toBeUndefined();
    expect(await signInLookup(config())("saved@example.test")).toBeUndefined();
    expect(await tableExists()).toBe(false);
  });
});
