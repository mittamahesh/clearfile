import { accountFingerprint } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { accountFingerprintKey } from "./account-key";

const SECRET = "synthetic-secret-for-fingerprints-0123456789";

describe("accountFingerprintKey", () => {
  it("is null when there is no secret or it is too short", () => {
    expect(accountFingerprintKey({})).toBeNull();
    expect(accountFingerprintKey({ SESSION_SECRET: "" })).toBeNull();
    expect(accountFingerprintKey({ SESSION_SECRET: "short" })).toBeNull();
  });

  it("is a key made from the secret, the same every time and different for another secret", () => {
    const key = accountFingerprintKey({ SESSION_SECRET: SECRET });
    const again = accountFingerprintKey({ SESSION_SECRET: SECRET });
    const other = accountFingerprintKey({ SESSION_SECRET: `${SECRET}x` });
    expect(key).not.toBeNull();
    if (key === null || again === null || other === null) return;
    expect(key.toString("utf8")).not.toContain(SECRET);
    expect(accountFingerprint(key, "135792461", "000123454417")).toBe(
      accountFingerprint(again, "135792461", "000123454417"),
    );
    expect(accountFingerprint(key, "135792461", "000123454417")).not.toBe(
      accountFingerprint(other, "135792461", "000123454417"),
    );
  });

  it("reads the process environment by default", () => {
    const before = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = SECRET;
    try {
      expect(accountFingerprintKey()).not.toBeNull();
    } finally {
      if (before === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = before;
    }
  });
});
