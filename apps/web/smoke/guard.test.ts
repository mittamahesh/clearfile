import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readSmokeSettings } from "./guard.ts";

const good = {
  SMOKE_BASE_URL: "https://example.vercel.app/",
  SMOKE_EMAIL: "someone@example.com",
  SMOKE_PASSWORD: "a-made-up-password",
};

describe("the smoke test guard", () => {
  it("accepts a full set and keeps only the origin of the address", () => {
    expect(
      readSmokeSettings({ ...good, SMOKE_BASE_URL: " https://example.vercel.app/files?x=1 " }),
    ).toEqual({
      ok: true,
      settings: {
        baseUrl: "https://example.vercel.app",
        email: "someone@example.com",
        password: "a-made-up-password",
      },
    });
  });

  it("stops with a clear message when SMOKE_BASE_URL is missing or blank", () => {
    for (const value of [undefined, "", "   "]) {
      const result = readSmokeSettings({ ...good, SMOKE_BASE_URL: value });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain("SMOKE_BASE_URL is not set");
        expect(result.message).toContain("never runs in CI");
      }
    }
  });

  it("refuses an address that is not https (http is only for localhost)", () => {
    for (const value of ["not a url", "ftp://example.com", "http://example.vercel.app"]) {
      expect(readSmokeSettings({ ...good, SMOKE_BASE_URL: value }).ok, value).toBe(false);
    }
    for (const value of ["http://localhost:3000", "http://127.0.0.1:3100", "http://[::1]:3000"]) {
      expect(readSmokeSettings({ ...good, SMOKE_BASE_URL: value }).ok, value).toBe(true);
    }
  });

  it("names a missing email or password, and never prints a value", () => {
    const noEmail = readSmokeSettings({ ...good, SMOKE_EMAIL: " " });
    const noPassword = readSmokeSettings({ ...good, SMOKE_PASSWORD: "" });
    const neither = readSmokeSettings({ SMOKE_BASE_URL: good.SMOKE_BASE_URL });
    expect(noEmail).toMatchObject({
      ok: false,
      message: expect.stringContaining("SMOKE_EMAIL not set"),
    });
    expect(noPassword).toMatchObject({
      ok: false,
      message: expect.stringContaining("SMOKE_PASSWORD not set"),
    });
    expect(neither).toMatchObject({
      ok: false,
      message: expect.stringContaining("SMOKE_EMAIL and SMOKE_PASSWORD not set"),
    });
    const bad = readSmokeSettings({ ...good, SMOKE_BASE_URL: "ftp://x.example" });
    for (const result of [noEmail, noPassword, bad]) {
      if (!result.ok) {
        expect(result.message).not.toContain(good.SMOKE_PASSWORD);
        expect(result.message).not.toContain(good.SMOKE_EMAIL);
      }
    }
  });
});

describe("pnpm smoke with no address", () => {
  it("prints the message and exits non-zero without starting a browser", () => {
    const run = spawnSync(process.execPath, [fileURLToPath(new URL("./run.ts", import.meta.url))], {
      env: { PATH: process.env.PATH ?? "" },
      encoding: "utf8",
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("SMOKE_BASE_URL is not set");
    expect(run.stdout).toBe("");
  });
});
