import { describe, expect, it } from "vitest";
import { canonicalMoney, normaliseValue } from "./fields";

describe("normaliseValue", () => {
  it("normalises money without floats", () => {
    expect(normaliseValue("money", "$212,400.18")).toEqual({ ok: true, value: "212400.18" });
    expect(normaliseValue("money", "5712")).toEqual({ ok: true, value: "5712.00" });
    expect(normaliseValue("money", "38.4")).toEqual({ ok: true, value: "38.40" });
    expect(normaliseValue("money", "0012.50")).toEqual({ ok: true, value: "12.50" });
    expect(normaliseValue("money", "about 200").ok).toBe(false);
    expect(normaliseValue("money", "-5.00").ok).toBe(false);
    expect(canonicalMoney("1.234")).toBeNull();
  });

  it("accepts only real ISO dates", () => {
    expect(normaliseValue("date", "2026-12-21")).toEqual({ ok: true, value: "2026-12-21" });
    expect(normaliseValue("date", "2026-02-30").ok).toBe(false);
    expect(normaliseValue("date", "21 Dec 2026").ok).toBe(false);
  });

  it("never completes a routing number that is not exactly nine digits", () => {
    expect(normaliseValue("routing", "135 792 461")).toEqual({ ok: true, value: "135792461" });
    expect(normaliseValue("routing", "13579461").ok).toBe(false);
    expect(normaliseValue("routing", "13579?461").ok).toBe(false);
    expect(normaliseValue("routing", "1357924611").ok).toBe(false);
  });

  it("wants exactly four digits for the account suffix", () => {
    expect(normaliseValue("last4", "9082")).toEqual({ ok: true, value: "9082" });
    expect(normaliseValue("last4", "00019082").ok).toBe(false);
    expect(normaliseValue("last4", "908").ok).toBe(false);
  });

  it("collapses whitespace in text and rejects empty text", () => {
    expect(normaliseValue("text", "  Harbor   Mortgage ")).toEqual({
      ok: true,
      value: "Harbor Mortgage",
    });
    expect(normaliseValue("text", "   ").ok).toBe(false);
  });
});
