import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OFFICE_NAME,
  isLiveMode,
  LIVE_MODE_UNKNOWN_MESSAGE,
  LIVE_NEEDS_SIGN_IN_MESSAGE,
  LIVE_NOT_READY_MESSAGE,
  readLiveSetup,
} from "./live-mode";
import { liveEnv, TEST_DATABASE_URL } from "./test-support/live-db";

afterEach(() => vi.unstubAllEnvs());

describe("readLiveSetup", () => {
  it("is the demo when WORKSPACE_MODE is unset, empty or demo, whatever else is set", () => {
    for (const mode of [undefined, "", "  ", "demo", "DEMO"]) {
      const env = { ...liveEnv(), WORKSPACE_MODE: mode };
      expect(readLiveSetup(env), String(mode)).toEqual({ mode: "demo" });
    }
    expect(readLiveSetup({})).toEqual({ mode: "demo" });
  });

  it("is live, with the office name and the people from the sign-in list, when all is set", () => {
    const setup = readLiveSetup(liveEnv({ OFFICE_NAME: "  Example Title Office  " }));
    expect(setup).toMatchObject({
      mode: "live",
      connectionString: TEST_DATABASE_URL,
      officeName: "Example Title Office",
    });
    if (setup.mode !== "live") throw new Error("not live");
    expect(setup.people.map((person) => [person.email, person.name, person.role])).toEqual([
      ["pat@example.test", "Pat Example", "processor"],
      ["cleo@example.test", "Cleo Example", "closer"],
      ["max@example.test", "Max Example", "manager"],
    ]);
    expect(Object.keys(setup.people[0] ?? {}).sort()).toEqual(["email", "name", "role"]);
  });

  it("names the office My office when OFFICE_NAME is missing or blank, and keeps it short", () => {
    for (const name of [undefined, "", "   "]) {
      const setup = readLiveSetup({ ...liveEnv(), OFFICE_NAME: name });
      expect(setup.mode === "live" && setup.officeName).toBe(DEFAULT_OFFICE_NAME);
    }
    const long = readLiveSetup(liveEnv({ OFFICE_NAME: "x".repeat(300) }));
    expect(long.mode === "live" && long.officeName).toHaveLength(100);
  });

  it("also reads the database address from POSTGRES_URL, the name some integrations use", () => {
    const { DATABASE_URL: _unused, ...rest } = liveEnv();
    expect(readLiveSetup({ ...rest, POSTGRES_URL: TEST_DATABASE_URL }).mode).toBe("live");
  });

  it("fails closed with the database sentence when the address is missing or unusable", () => {
    for (const bad of [undefined, "", "not a url", "mysql://u:p@h/db"]) {
      expect(readLiveSetup({ ...liveEnv(), DATABASE_URL: bad })).toEqual({
        mode: "unavailable",
        message: LIVE_NOT_READY_MESSAGE,
      });
    }
    expect(LIVE_NOT_READY_MESSAGE).toBe("Live mode is on but the database is not set up.");
  });

  it("fails closed when sign-in is off or not set up, so a real office is never open to everyone", () => {
    const { AUTH_MODE: _a, ...noAuth } = liveEnv();
    expect(readLiveSetup(noAuth)).toEqual({
      mode: "unavailable",
      message: LIVE_NEEDS_SIGN_IN_MESSAGE,
    });
    expect(readLiveSetup({ ...liveEnv(), SESSION_SECRET: "short" }).mode).toBe("unavailable");
  });

  it("fails closed on a mode it does not know, instead of quietly running the demo", () => {
    expect(readLiveSetup({ ...liveEnv(), WORKSPACE_MODE: "lvie" })).toEqual({
      mode: "unavailable",
      message: LIVE_MODE_UNKNOWN_MESSAGE,
    });
  });
});

describe("isLiveMode", () => {
  it("is false for the demo and true for a live workspace, ready or not", () => {
    expect(isLiveMode({})).toBe(false);
    expect(isLiveMode(liveEnv())).toBe(true);
    expect(isLiveMode({ WORKSPACE_MODE: "live" })).toBe(true);
  });

  it("reads the server environment by default", () => {
    expect(isLiveMode()).toBe(false);
    vi.stubEnv("WORKSPACE_MODE", "live");
    expect(isLiveMode()).toBe(true);
  });
});
