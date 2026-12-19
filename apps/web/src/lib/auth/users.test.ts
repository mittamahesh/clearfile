import { describe, expect, it } from "vitest";
import { TEST_USERS } from "../test-support/auth-fixtures";
import { findUser, normaliseEmail, parseUsers } from "./users";

const [pat] = TEST_USERS;
const entry = (changes: Record<string, unknown>) => ({ ...pat, ...changes });

describe("parseUsers", () => {
  it("reads a list of people", () => {
    const users = parseUsers(JSON.stringify(TEST_USERS));
    expect(users.map((u) => [u.email, u.role])).toEqual([
      ["pat@example.test", "processor"],
      ["cleo@example.test", "closer"],
      ["max@example.test", "manager"],
    ]);
  });

  it("lower-cases and trims the email and trims the name", () => {
    const [user] = parseUsers(
      JSON.stringify([entry({ email: "  Pat@Example.TEST ", name: " Pat " })]),
    );
    expect(user).toMatchObject({ email: "pat@example.test", name: "Pat" });
  });

  it("skips what is not valid and keeps the rest", () => {
    const raw = JSON.stringify([
      entry({ role: "client" }),
      entry({ role: "admin" }),
      entry({ role: undefined }),
      entry({ email: "not-an-email" }),
      entry({ email: `${"a".repeat(250)}@example.test` }),
      entry({ name: "" }),
      entry({ name: "x".repeat(101) }),
      entry({ name: "Bad\nName" }),
      entry({ name: "Bad\u007fName" }),
      entry({ hash: "plain-password" }),
      entry({ hash: 42 }),
      entry({ email: 42 }),
      entry({ name: 42 }),
      null,
      "text",
      42,
      TEST_USERS[1],
    ]);
    expect(parseUsers(raw).map((u) => u.email)).toEqual(["cleo@example.test"]);
  });

  it("keeps only the first entry for a repeated email, whatever its case", () => {
    const raw = JSON.stringify([
      entry({ role: "processor" }),
      entry({ email: "PAT@example.test", role: "manager" }),
    ]);
    expect(parseUsers(raw)).toHaveLength(1);
    expect(parseUsers(raw)[0]?.role).toBe("processor");
  });

  it("returns nobody for missing, empty, broken or non-list input", () => {
    for (const raw of [undefined, "", "not json", "{}", "null", '"x"', "[]"]) {
      expect(parseUsers(raw)).toEqual([]);
    }
  });

  it("reads at most 200 entries", () => {
    const many = Array.from({ length: 205 }, (_, i) => entry({ email: `person${i}@example.test` }));
    expect(parseUsers(JSON.stringify(many))).toHaveLength(200);
  });
});

describe("findUser", () => {
  const users = parseUsers(JSON.stringify(TEST_USERS));

  it("matches an email without regard to case or spaces", () => {
    expect(findUser(users, " CLEO@Example.test ")?.name).toBe("Cleo Example");
    expect(normaliseEmail(" A@B.C ")).toBe("a@b.c");
  });

  it("finds nobody for an email that is not listed", () => {
    expect(findUser(users, "nobody@example.test")).toBeUndefined();
  });
});
