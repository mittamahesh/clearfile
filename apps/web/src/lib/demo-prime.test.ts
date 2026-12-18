import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { primeDemo } from "./demo-prime";

describe("primeDemo", () => {
  it("brings in the Maple payoff and wire change and the Oak documents, and sends nothing", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const { ledger } = rt.ctx;
    expect(ledger.instructions["file-123-maple"]?.changePending).toBe(true);
    expect(Object.keys(ledger.readings)).toEqual(
      expect.arrayContaining([
        "doc-payoff-maple",
        "doc-wire-maple-changed",
        "doc-hoa-oak",
        "doc-tax-oak",
        "doc-fees-oak",
      ]),
    );
    expect(rt.outbox.sent).toHaveLength(0);
  });

  it("runs once per workspace, even when called together, and again for a fresh one", async () => {
    const rt = createDemoRuntime({ env: {} });
    const [a, b] = [primeDemo(rt), primeDemo(rt)];
    expect(a).toBe(b);
    await a;
    const events = rt.ctx.audit.list(rt.ctx.tenantId).length;
    await primeDemo(rt);
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(events);
    const fresh = createDemoRuntime({ env: {} });
    await primeDemo(fresh);
    expect(fresh.ctx.ledger.readings["doc-fees-oak"]).toBeDefined();
  });

  it("does not repeat work that another screen already did", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const events = rt.ctx.audit.list(rt.ctx.tenantId).length;
    await primeDemo({ ...rt });
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(events);
  });

  it("lets a failed run be tried again", async () => {
    const rt = createDemoRuntime({ env: {} });
    const broken = { ...rt, ctx: { ...rt.ctx, ledger: undefined } } as unknown as typeof rt;
    await expect(primeDemo(broken)).rejects.toBeDefined();
    await expect(primeDemo(broken)).rejects.toBeDefined();
  });
});
