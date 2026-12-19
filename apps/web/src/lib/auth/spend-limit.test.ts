import { afterEach, describe, expect, it } from "vitest";
import {
  createSpendLedger,
  DAILY_LIMIT_MESSAGE,
  DEFAULT_PER_DAY,
  DEFAULT_PER_USER_PER_DAY,
  reserveAiUpload,
  resetSpendLedger,
  spendLimitsFrom,
  utcDay,
} from "./spend-limit";

const DAY = Date.UTC(2026, 11, 19, 10, 0, 0);
const HOUR = 3_600_000;

afterEach(() => resetSpendLedger());

describe("spendLimitsFrom", () => {
  it("defaults to 20 per person and 100 in all", () => {
    expect(spendLimitsFrom({})).toEqual({ perUser: 20, perDay: 100 });
    expect([DEFAULT_PER_USER_PER_DAY, DEFAULT_PER_DAY]).toEqual([20, 100]);
  });

  it("reads whole numbers, including zero, and falls back for anything else", () => {
    expect(
      spendLimitsFrom({ AI_UPLOADS_PER_USER_PER_DAY: "3", AI_UPLOADS_PER_DAY: " 7 " }),
    ).toEqual({ perUser: 3, perDay: 7 });
    expect(spendLimitsFrom({ AI_UPLOADS_PER_DAY: "0" }).perDay).toBe(0);
    for (const bad of ["", "-1", "2.5", "ten", "1e3", "9999999999"]) {
      expect(
        spendLimitsFrom({ AI_UPLOADS_PER_DAY: bad, AI_UPLOADS_PER_USER_PER_DAY: bad }),
      ).toEqual({ perUser: 20, perDay: 100 });
    }
  });
});

describe("createSpendLedger", () => {
  const limits = { perUser: 2, perDay: 3 };

  it("stops one person at their own limit without counting the refused try", () => {
    const ledger = createSpendLedger();
    expect(ledger.reserve("pat", DAY, limits)).toBe(true);
    expect(ledger.reserve("pat", DAY, limits)).toBe(true);
    expect(ledger.reserve("pat", DAY, limits)).toBe(false);
    expect(ledger.reserve("pat", DAY, limits)).toBe(false);
    expect(ledger.reserve("cleo", DAY, limits)).toBe(true); // the third of the day, not the fifth
    expect(ledger.reserve("cleo", DAY, limits)).toBe(false); // the day is full
  });

  it("stops everyone at the daily total", () => {
    const ledger = createSpendLedger();
    for (const person of ["a", "b", "c"]) expect(ledger.reserve(person, DAY, limits)).toBe(true);
    expect(ledger.reserve("d", DAY, limits)).toBe(false);
  });

  it("with nobody signed in, only the daily total applies", () => {
    const ledger = createSpendLedger();
    for (let i = 0; i < 3; i += 1) expect(ledger.reserve(null, DAY, limits)).toBe(true);
    expect(ledger.reserve(null, DAY, limits)).toBe(false);
  });

  it("starts again at midnight UTC", () => {
    const ledger = createSpendLedger();
    for (let i = 0; i < 3; i += 1) ledger.reserve(null, DAY, limits);
    expect(ledger.reserve(null, DAY + 14 * HOUR, limits)).toBe(true);
    expect(utcDay(DAY)).toBe("2026-12-19");
    expect(utcDay(DAY + 14 * HOUR)).toBe("2026-12-20");
  });

  it("allows nothing when the limit is zero", () => {
    expect(createSpendLedger().reserve(null, DAY, { perUser: 0, perDay: 0 })).toBe(false);
    expect(createSpendLedger().reserve("pat", DAY, { perUser: 0, perDay: 5 })).toBe(false);
  });
});

describe("reserveAiUpload", () => {
  it("shares one ledger and reads the limits from the environment each time", () => {
    const env = { AI_UPLOADS_PER_DAY: "2", AI_UPLOADS_PER_USER_PER_DAY: "1" };
    expect(reserveAiUpload("pat", DAY, env)).toBe(true);
    expect(reserveAiUpload("pat", DAY, env)).toBe(false);
    expect(reserveAiUpload("cleo", DAY, env)).toBe(true);
    expect(reserveAiUpload("max", DAY, env)).toBe(false);
    expect(reserveAiUpload("max", DAY, { AI_UPLOADS_PER_DAY: "5" })).toBe(true);
  });

  it("has a plain refusal sentence", () => {
    expect(DAILY_LIMIT_MESSAGE).toBe(
      "The daily limit for AI reading has been reached. Try again tomorrow or ask an administrator.",
    );
  });
});
