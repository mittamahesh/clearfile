import { expect, test } from "@playwright/test";

// A fourth copy of the app (port 3103, see playwright.config.ts) asked to run a live workspace
// with no database set up. It needs no database and sends nothing anywhere: it must fail closed.

const NO_DATABASE_PORT = 3103;
const SENTENCE = "Live mode is on but the database is not set up.";

test.use({ baseURL: `http://localhost:${NO_DATABASE_PORT}` });

test.describe("live mode with no database", () => {
  test("answers every page with a plain 503 and shows no demo data", async ({ request }) => {
    for (const path of ["/", "/login", "/files/file-123-maple", "/money"]) {
      const response = await request.get(path, { headers: { accept: "text/html" } });
      expect(response.status(), path).toBe(503);
      const body = await response.text();
      expect(body).toContain(SENTENCE);
      expect(body).not.toContain("Maple");
    }
  });

  test("answers an action post with the same 503, not a fall back to memory", async ({
    request,
  }) => {
    const response = await request.post("/", {
      headers: { "next-action": "00", accept: "text/x-component" },
    });
    expect(response.status()).toBe(503);
  });

  test("the deep health check says 503 for a monitor, in the same word", async ({ request }) => {
    const response = await request.get("/api/health?deep=1");
    expect(response.status()).toBe(503);
    expect(await response.json()).toEqual({
      status: "unavailable",
      mode: "live",
      database: "not-configured",
    });
  });

  test("keeps the health check up and says why, in a word", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      mode: "live",
      database: "not-configured",
    });
  });
});
