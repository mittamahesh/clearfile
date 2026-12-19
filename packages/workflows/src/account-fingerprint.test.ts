import { describe, expect, it } from "vitest";
import { accountFingerprint, deriveFingerprintKey } from "./account-fingerprint";

const SECRET = "synthetic-secret-for-fingerprints-0123456789";

describe("deriveFingerprintKey", () => {
  it("is the same for the same secret and different for another", () => {
    expect(deriveFingerprintKey(SECRET).equals(deriveFingerprintKey(SECRET))).toBe(true);
    expect(deriveFingerprintKey(SECRET).equals(deriveFingerprintKey(`${SECRET}x`))).toBe(false);
  });

  it("is not the secret itself, and refuses an empty secret", () => {
    expect(deriveFingerprintKey(SECRET).toString("utf8")).not.toContain(SECRET);
    expect(() => deriveFingerprintKey("")).toThrow(/secret/i);
  });
});

describe("accountFingerprint", () => {
  const key = deriveFingerprintKey(SECRET);

  it("is a fixed-size keyed hash that does not contain the number", () => {
    const print = accountFingerprint(key, "135792461", "000123454417");
    expect(print).toMatch(/^[0-9a-f]{64}$/);
    expect(print).not.toContain("0123454417");
    expect(accountFingerprint(key, "135792461", "000123454417")).toBe(print);
  });

  it("changes with the routing number, the account number and the key, even for the same last four", () => {
    const base = accountFingerprint(key, "135792461", "000123454417");
    expect(accountFingerprint(key, "021000021", "000123454417")).not.toBe(base);
    expect(accountFingerprint(key, "135792461", "000999904417")).not.toBe(base);
    expect(
      accountFingerprint(deriveFingerprintKey(`${SECRET}x`), "135792461", "000123454417"),
    ).not.toBe(base);
  });

  it("ignores spaces and dashes a person typed, so the same number always matches", () => {
    expect(accountFingerprint(key, "135792461", "0001 2345 4417")).toBe(
      accountFingerprint(key, "135792461", "000123454417"),
    );
  });

  it("cannot be fooled by moving a digit between routing and account", () => {
    expect(accountFingerprint(key, "13579246", "1000123454417")).not.toBe(
      accountFingerprint(key, "135792461", "000123454417"),
    );
  });
});
