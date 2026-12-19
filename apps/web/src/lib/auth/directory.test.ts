import { describe, expect, it, vi } from "vitest";
import { TEST_USERS } from "../test-support/auth-fixtures";
import { createDirectory } from "./directory";
import { parseUsers } from "./users";

const env = parseUsers(JSON.stringify(TEST_USERS));
const saved = { ...env[0], email: "saved@example.test", name: "Saved Example" } as (typeof env)[0];

describe("createDirectory without a database", () => {
  const { forSession, forSignIn } = createDirectory(env, null);
  it("finds the people in the environment, in any case, and nobody else", async () => {
    expect((await forSession("PAT@example.test"))?.name).toBe("Pat Example");
    expect(await forSession("nobody@example.test")).toBeUndefined();
    expect((await forSignIn("cleo@example.test"))?.name).toBe("Cleo Example");
    expect(await forSignIn("nobody@example.test")).toBeUndefined();
  });
});

describe("createDirectory with people added in the app", () => {
  it("does not ask the database for a person who is in the environment, per request", async () => {
    const lookup = vi.fn(async () => saved);
    const { forSession } = createDirectory(env, lookup);
    expect((await forSession("pat@example.test"))?.name).toBe("Pat Example");
    expect(lookup).not.toHaveBeenCalled();
    expect((await forSession("saved@example.test"))?.name).toBe("Saved Example");
    expect(lookup).toHaveBeenCalledOnce();
  });

  it("asks the database at sign-in even for a person in the environment, and the environment wins", async () => {
    const clash = { ...saved, email: "pat@example.test", name: "Impostor" };
    const lookup = vi.fn(async (email: string) => (email === clash.email ? clash : saved));
    const { forSignIn } = createDirectory(env, lookup);
    expect((await forSignIn("pat@example.test"))?.name).toBe("Pat Example");
    expect(lookup).toHaveBeenCalledWith("pat@example.test");
    expect((await forSignIn("saved@example.test"))?.name).toBe("Saved Example");
  });

  it("says nobody when neither list has the email", async () => {
    const { forSession, forSignIn } = createDirectory(env, async () => undefined);
    expect(await forSession("nobody@example.test")).toBeUndefined();
    expect(await forSignIn("nobody@example.test")).toBeUndefined();
  });

  it("lets a database failure through at sign-in and for a request (the caller decides what it means)", async () => {
    const down = async () => {
      throw new Error("down");
    };
    const { forSession, forSignIn } = createDirectory(env, down);
    await expect(forSession("saved@example.test")).rejects.toThrow("down");
    await expect(forSignIn("pat@example.test")).rejects.toThrow("down");
  });
});
