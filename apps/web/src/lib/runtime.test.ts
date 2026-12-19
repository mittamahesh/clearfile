import { afterEach, describe, expect, it, vi } from "vitest";
import { primeDemo } from "./demo-prime";
import { LIVE_NOT_READY_MESSAGE, MONEY_OFF_MESSAGE } from "./live-mode";
import { resetLive } from "./live-workspace";
import {
  getMoneyWorkspace,
  getRuntime,
  getWorkspace,
  LiveMoneyOffError,
  MORNING_MAIL,
  playMorning,
  resetRuntime,
} from "./runtime";
import { freshDatabase, liveEnv } from "./test-support/live-db";

vi.mock("@clearfile/db", async (original) =>
  (await import("./test-support/live-db")).withPglite(await original()),
);

afterEach(async () => {
  resetRuntime();
  vi.unstubAllEnvs();
  await resetLive();
  await freshDatabase();
});

const goLive = (extra: Record<string, string> = {}) => {
  for (const [name, value] of Object.entries(liveEnv(extra))) vi.stubEnv(name, value);
};

describe("getRuntime", () => {
  it("returns the same workspace on every call", () => {
    expect(getRuntime()).toBe(getRuntime());
  });

  it("starts from the seed again after a reset", () => {
    const first = getRuntime();
    resetRuntime();
    expect(getRuntime()).not.toBe(first);
  });

  it("runs on recorded AI answers by default, with no key needed", () => {
    expect(getRuntime().mode).toBe("recorded");
  });
});

describe("getWorkspace", () => {
  it("plays the morning once and hands every caller the same workspace", async () => {
    const [a, b] = await Promise.all([getWorkspace(), getWorkspace()]);
    expect(a).toBe(b);
    expect(a).toBe(getRuntime());
    for (const id of MORNING_MAIL) expect(a.ctx.ledger.inbox[id]).toBeDefined();
    expect(a.ctx.ledger.readings["doc-payoff-maple"]).toBeDefined();
    expect(a.outbox.sent).toHaveLength(0);
  });

  it("shares the money screens' priming, so the changed wire instructions are already held", async () => {
    const rt = await getWorkspace();
    expect(rt.ctx.ledger.inbox["email-maple-wire-change"]?.outcome).toBe("held");
    expect(rt.ctx.ledger.inbox["email-oak-hoa"]).toBeDefined();
  });

  it("leaves the rest of the demo mail for a person to feed in", async () => {
    const rt = await getWorkspace();
    expect(rt.ctx.ledger.inbox["email-birch-contract"]).toBeUndefined();
    expect(rt.ctx.ledger.inbox["email-elm-payoff"]).toBeUndefined();
  });

  it("does not play a morning step twice when the money screens primed first", async () => {
    const rt = getRuntime();
    await primeDemo(rt);
    const before = Object.keys(rt.ctx.ledger.inbox).length;
    await playMorning(rt);
    await playMorning(rt);
    expect(Object.keys(rt.ctx.ledger.inbox).length).toBe(before + 3);
  });

  it("plays the morning again after a reset", async () => {
    const first = await getWorkspace();
    resetRuntime();
    const second = await getWorkspace();
    expect(second).not.toBe(first);
    expect(second.ctx.ledger.readings["doc-payoff-maple"]).toBeDefined();
  });
});

describe("mode selection", () => {
  it("is the demo when WORKSPACE_MODE is not set, even with a database address in the environment", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://u:p@db.synthetic.test/db");
    const rt = await getWorkspace();
    expect(rt.workspace).toBe("demo");
    expect(rt).toBe(getRuntime());
    expect(rt.ctx.store.files.list(rt.ctx.tenantId).length).toBeGreaterThan(0);
  });

  it("is a saved office that starts empty when WORKSPACE_MODE=live, with no demo priming", async () => {
    goLive({ OFFICE_NAME: "Example Title Office" });
    const rt = await getWorkspace();
    expect(rt.workspace).toBe("live");
    expect(rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name).toBe("Example Title Office");
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toEqual([]);
    expect(rt.ctx.store.documents.list(rt.ctx.tenantId)).toEqual([]);
    expect(rt.ctx.ledger.inbox).toEqual({});
    expect(rt.ctx.ledger.readings).toEqual({});
    expect(rt.ctx.store.users.list(rt.ctx.tenantId).map((u) => u.name)).toEqual([
      "Pat Example",
      "Cleo Example",
      "Max Example",
    ]);
  });

  it("names the office My office when OFFICE_NAME is not set", async () => {
    goLive();
    const rt = await getWorkspace();
    expect(rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name).toBe("My office");
  });

  it("hands a live request its own copy each time, never the demo's shared one", async () => {
    goLive();
    const [a, b] = [await getWorkspace(), await getWorkspace()];
    expect(a).not.toBe(b);
    expect(a.ctx).not.toBe(b.ctx);
  });

  it("refuses the money actions' synchronous workspace in live mode, and says why", () => {
    goLive();
    expect(() => getRuntime()).toThrow(LiveMoneyOffError);
    expect(() => getRuntime()).toThrow(MONEY_OFF_MESSAGE);
    expect(MONEY_OFF_MESSAGE).toBe("Money actions are not switched on for live workspaces yet.");
  });

  it("gives the money screens the primed demo, or in live mode the saved office to read", async () => {
    const demo = await getMoneyWorkspace();
    expect(demo).toBe(getRuntime());
    expect(demo.ctx.ledger.inbox["email-maple-wire-change"]?.outcome).toBe("held");
    goLive();
    const live = await getMoneyWorkspace();
    expect(live.workspace).toBe("live");
    expect(live.ctx.ledger.inbox).toEqual({});
  });
});

describe("a live workspace that cannot start", () => {
  it("fails closed with a plain sentence when the database address is missing, and never uses memory", async () => {
    goLive({ DATABASE_URL: "" });
    const error = await getWorkspace().catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      name: "LiveUnavailableError",
      message: "Live mode is on but the database is not set up.",
    });
    expect(LIVE_NOT_READY_MESSAGE).toBe("Live mode is on but the database is not set up.");
    // The demo's shared workspace was not touched or made.
    resetRuntime();
    vi.stubEnv("WORKSPACE_MODE", "");
    expect((await getWorkspace()).workspace).toBe("demo");
  });

  it("fails closed for an address that is not a Postgres address, without repeating it", async () => {
    goLive({ DATABASE_URL: "mysql://someone:hunter2@db.synthetic.test/db" });
    const error = (await getWorkspace().catch((caught: unknown) => caught)) as Error;
    expect(error.message).toBe(LIVE_NOT_READY_MESSAGE);
    expect(JSON.stringify(error)).not.toContain("hunter2");
  });
});
