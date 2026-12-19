import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetLive } from "../../../lib/live-workspace";
import { freshDatabase, liveEnv, testDb } from "../../../lib/test-support/live-db";
import { GET } from "./route";

vi.mock("@clearfile/db", async (original) =>
  (await import("../../../lib/test-support/live-db")).withPglite(await original()),
);

const stubLive = (extra: Record<string, string> = {}) => {
  for (const [name, value] of Object.entries(liveEnv(extra))) vi.stubEnv(name, value);
};

beforeEach(() => vi.stubEnv("AUTH_MODE", undefined));
afterEach(async () => {
  vi.unstubAllEnvs();
  await resetLive();
  await freshDatabase();
});

describe("GET /api/health", () => {
  it("in the demo answers 200 with the status, the mode and no database, and is never cached", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.json()).toEqual({
      status: "ok",
      mode: "demo",
      database: "not-configured",
    });
  });

  it("in live mode says the database is fine when one cheap query answers", async () => {
    stubLive();
    expect(await (await GET()).json()).toEqual({ status: "ok", mode: "live", database: "ok" });
  });

  it("in live mode says it is not configured when the address is missing, and tries nothing", async () => {
    stubLive({ DATABASE_URL: "" });
    expect(await (await GET()).json()).toEqual({
      status: "ok",
      mode: "live",
      database: "not-configured",
    });
  });

  it("in live mode says unreachable when the query fails, and never repeats the driver or the address", async () => {
    stubLive();
    testDb.down = true;
    const response = await GET();
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ status: "ok", mode: "live", database: "unreachable" });
    for (const secret of ["synthetic.test", "synthetic-password", "ECONNREFUSED", "postgres://"]) {
      expect(text).not.toContain(secret);
    }
  });
});
