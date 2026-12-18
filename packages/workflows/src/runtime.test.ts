import { RecordedTransport } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { createDemoRuntime } from "./runtime";

describe("createDemoRuntime", () => {
  it("runs on recorded answers when nothing is set", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(rt.mode).toBe("recorded");
    expect(rt.transport).toBeInstanceOf(RecordedTransport);
    expect(rt.outbox.sent).toEqual([]);
    expect(rt.actAs("closer").name).toBe("Cleo Closer");
  });

  it("stays on recorded answers when AI_MODE=live but no key is set", () => {
    expect(createDemoRuntime({ env: { AI_MODE: "live" } }).mode).toBe("recorded");
  });

  it("stays on recorded answers when a key is set but live was not asked for", () => {
    expect(createDemoRuntime({ env: { MODELGATE_API_KEY: "test-only" } }).mode).toBe("recorded");
  });

  it("uses the live transport only when AI_MODE=live and a key is set, without calling it", () => {
    const rt = createDemoRuntime({ env: { AI_MODE: "live", MODELGATE_API_KEY: "test-only" } });
    expect(rt.mode).toBe("live");
    expect(rt.transport).not.toBeInstanceOf(RecordedTransport);
  });

  it("picks the Gemini transport only with AI_PROVIDER=gemini, live, and a Gemini key", () => {
    const gemini = createDemoRuntime({
      env: { AI_MODE: "live", AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-only" },
    });
    expect(gemini.mode).toBe("live");
    // A gateway key alone does not turn Gemini on, and a Gemini key alone does not turn live on.
    expect(
      createDemoRuntime({
        env: { AI_MODE: "live", AI_PROVIDER: "gemini", MODELGATE_API_KEY: "test-only" },
      }).mode,
    ).toBe("recorded");
    expect(createDemoRuntime({ env: { AI_PROVIDER: "gemini", GEMINI_API_KEY: "x" } }).mode).toBe(
      "recorded",
    );
  });

  it("can be given its own clock and ids", () => {
    let n = 0;
    const rt = createDemoRuntime({
      env: {},
      deps: { now: () => "2026-12-18T10:00:00.000Z", newId: () => `x-${++n}` },
    });
    expect(rt.ctx.deps.now()).toBe("2026-12-18T10:00:00.000Z");
  });
});
