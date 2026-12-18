import { describe, expect, it } from "vitest";
import {
  canonicalMoney,
  choicesIn,
  FIELDS_BY_KIND,
  FREQUENCY_CHOICES,
  normaliseValue,
} from "./fields";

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

describe("choice fields", () => {
  it("normalises the ways a frequency is written", () => {
    const frequency = (raw: string) => normaliseValue("choice", raw, FREQUENCY_CHOICES);
    expect(frequency("Monthly")).toEqual({ ok: true, value: "monthly" });
    expect(frequency("per month")).toEqual({ ok: true, value: "monthly" });
    expect(frequency("Quarterly")).toEqual({ ok: true, value: "quarterly" });
    expect(frequency("Semi-Annually")).toEqual({ ok: true, value: "semi-annually" });
    expect(frequency("semiannual")).toEqual({ ok: true, value: "semi-annually" });
    expect(frequency("twice a year")).toEqual({ ok: true, value: "semi-annually" });
    expect(frequency("Annually")).toEqual({ ok: true, value: "annually" });
    expect(frequency("yearly")).toEqual({ ok: true, value: "annually" });
  });

  it("refuses an answer that is not one choice", () => {
    expect(normaliseValue("choice", "unknown", FREQUENCY_CHOICES).ok).toBe(false);
    expect(normaliseValue("choice", "monthly or annually", FREQUENCY_CHOICES).ok).toBe(false);
    expect(normaliseValue("choice", "monthly").ok).toBe(false);
    expect(normaliseValue("choice", "", FREQUENCY_CHOICES).ok).toBe(false);
  });

  it("finds every choice a text shows, and never counts semi-annual as annual", () => {
    expect(choicesIn(FREQUENCY_CHOICES, "Billed semi-annually")).toEqual(["semi-annually"]);
    expect(choicesIn(FREQUENCY_CHOICES, "Billed annually or monthly")).toEqual([
      "monthly",
      "annually",
    ]);
    expect(choicesIn(FREQUENCY_CHOICES, "no frequency here")).toEqual([]);
  });

  it("gives the HOA statement a frequency field with the allowed choices", () => {
    const def = FIELDS_BY_KIND["hoa-statement"].find((f) => f.key === "assessment_frequency");
    expect(def?.type).toBe("choice");
    expect(def?.choices?.map((c) => c.value)).toEqual([
      "monthly",
      "quarterly",
      "semi-annually",
      "annually",
    ]);
  });
});

describe("field cues", () => {
  const cueMatches = (kind: keyof typeof FIELDS_BY_KIND, key: string, text: string) =>
    FIELDS_BY_KIND[kind].find((f) => f.key === key)?.cues.some((cue) => cue.test(text));

  it("knows the words real documents use", () => {
    expect(cueMatches("hoa-statement", "payee_name", "Make checks payable to")).toBe(true);
    expect(cueMatches("hoa-statement", "payee_name", "Remit to")).toBe(true);
    expect(cueMatches("hoa-statement", "payee_name", "Sample Hills Owners Association")).toBe(true);
    expect(cueMatches("payoff-letter", "payee_name", "Make check to")).toBe(true);
    expect(cueMatches("tax-bill", "due_date", "If Postmarked By")).toBe(true);
    expect(cueMatches("tax-bill", "due_date", "Delinquent after")).toBe(true);
    expect(cueMatches("tax-bill", "due_date", "Pay by")).toBe(true);
    expect(cueMatches("tax-bill", "parcel_number", "Alt Key 123")).toBe(true);
    expect(cueMatches("tax-bill", "parcel_number", "APN 123")).toBe(true);
    expect(cueMatches("tax-bill", "parcel_number", "Account Number")).toBe(true);
    expect(cueMatches("tax-bill", "tax_amount", "Combined taxes and assessments")).toBe(true);
    expect(cueMatches("tax-bill", "tax_amount", "Amount due")).toBe(true);
  });

  it("does not take a payoff for a payee", () => {
    expect(cueMatches("hoa-statement", "payee_name", "Payoff statement")).toBe(false);
  });
});
