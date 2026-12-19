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

  describe("with ?deep=1, for uptime monitors", () => {
    const deep = (value = "1") => GET(new Request(`http://localhost/api/health?deep=${value}`));

    it("answers 200 when the database answers, and in the demo, where there is none to ask", async () => {
      expect((await deep()).status).toBe(200);
      expect(await (await deep()).json()).toEqual({
        status: "ok",
        mode: "demo",
        database: "not-configured",
      });
      stubLive();
      const response = await deep("true");
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: "ok", mode: "live", database: "ok" });
    });

    it("answers 503 when a live office's database cannot be reached, and never repeats the driver or the address", async () => {
      stubLive();
      testDb.down = true;
      const response = await deep();
      const text = await response.text();
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(JSON.parse(text)).toEqual({
        status: "unavailable",
        mode: "live",
        database: "unreachable",
      });
      for (const secret of [
        "synthetic.test",
        "synthetic-password",
        "ECONNREFUSED",
        "postgres://",
      ]) {
        expect(text).not.toContain(secret);
      }
      // The plain check is for liveness: the server is up, so it still says 200.
      expect((await GET()).status).toBe(200);
    });

    it("answers 503 when a live office has no database set up", async () => {
      stubLive({ DATABASE_URL: "" });
      const response = await deep();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        status: "unavailable",
        mode: "live",
        database: "not-configured",
      });
    });

    it("treats any other value as the plain check", async () => {
      stubLive();
      testDb.down = true;
      expect((await deep("0")).status).toBe(200);
      expect((await GET(new Request("http://localhost/api/health"))).status).toBe(200);
    });
  });
});
