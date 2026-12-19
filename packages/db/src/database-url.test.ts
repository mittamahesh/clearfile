import { describe, expect, it } from "vitest";
import { readDatabaseUrl } from "./database-url";

const ADDRESS = "postgres://app@db.example.test:5432/clearfile?sslmode=require";

describe("readDatabaseUrl", () => {
  it("uses DATABASE_URL", () => {
    expect(readDatabaseUrl({ DATABASE_URL: ADDRESS })).toEqual({
      ok: true,
      connectionString: ADDRESS,
    });
  });

  it("falls back to POSTGRES_URL, and prefers DATABASE_URL when both are set", () => {
    expect(readDatabaseUrl({ POSTGRES_URL: ` ${ADDRESS} ` })).toEqual({
      ok: true,
      connectionString: ADDRESS,
    });
    expect(readDatabaseUrl({ DATABASE_URL: ADDRESS, POSTGRES_URL: "postgres://other/x" })).toEqual({
      ok: true,
      connectionString: ADDRESS,
    });
    expect(readDatabaseUrl({ DATABASE_URL: "   ", POSTGRES_URL: ADDRESS }).ok).toBe(true);
  });

  it("accepts the postgresql:// spelling", () => {
    expect(readDatabaseUrl({ DATABASE_URL: "postgresql://db.example.test/x" }).ok).toBe(true);
  });

  it.each([
    [{}, "not set"],
    [{ DATABASE_URL: "" }, "not set"],
    [{ DATABASE_URL: "not an address" }, "not a valid address"],
    [{ DATABASE_URL: "mysql://db.example.test/x" }, "must start with postgres://"],
    [{ DATABASE_URL: "postgres:///nohost" }, "no host"],
  ])("refuses %j", (env, reason) => {
    const result = readDatabaseUrl(env);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain(reason);
  });

  it("never repeats the string it refused", () => {
    const secret = "mysql://admin:hunter2-secret@db.example.test/x";
    const result = readDatabaseUrl({ DATABASE_URL: secret });
    expect(JSON.stringify(result)).not.toContain("hunter2");
  });
});
