import { afterEach, describe, expect, it } from "vitest";
import { getRuntime, getWorkspace, MORNING_MAIL, resetRuntime } from "./runtime";

afterEach(() => resetRuntime());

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

  it("leaves the rest of the demo mail for a person to feed in", async () => {
    const rt = await getWorkspace();
    expect(rt.ctx.ledger.inbox["email-birch-contract"]).toBeUndefined();
    expect(rt.ctx.ledger.inbox["email-maple-wire-change"]).toBeUndefined();
  });

  it("plays the morning again after a reset", async () => {
    const first = await getWorkspace();
    resetRuntime();
    const second = await getWorkspace();
    expect(second).not.toBe(first);
    expect(second.ctx.ledger.readings["doc-payoff-maple"]).toBeDefined();
  });
});
