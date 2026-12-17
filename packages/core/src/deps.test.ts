import { describe, expect, it } from "vitest";
import { fixedClock, sequentialIds, systemDeps, testDeps } from "./deps";
import { ok, refuse } from "./result";

describe("deps", () => {
  it("fixedClock repeats, or advances when asked", () => {
    const still = fixedClock("2026-03-02T09:00:00.000Z");
    expect(still()).toBe("2026-03-02T09:00:00.000Z");
    expect(still()).toBe("2026-03-02T09:00:00.000Z");
    const stepping = fixedClock("2026-03-02T09:00:00.000Z", 1000);
    expect(stepping()).toBe("2026-03-02T09:00:00.000Z");
    expect(stepping()).toBe("2026-03-02T09:00:01.000Z");
  });

  it("sequentialIds counts up", () => {
    const next = sequentialIds("evt");
    expect([next(), next()]).toEqual(["evt-1", "evt-2"]);
  });

  it("testDeps is deterministic", () => {
    const deps = testDeps();
    expect(deps.newId()).toBe("id-1");
    expect(deps.now()).toBe("2026-03-02T09:00:00.000Z");
  });

  it("systemDeps gives real values", () => {
    expect(Number.isNaN(Date.parse(systemDeps.now()))).toBe(false);
    expect(systemDeps.newId()).not.toBe(systemDeps.newId());
  });

  it("result helpers build both shapes", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(refuse("no")).toEqual({ ok: false, reason: "no" });
  });
});
