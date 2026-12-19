import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARAMS,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  parseHash,
  verifyAgainstNobody,
  verifyPassword,
} from "./password";

// Throwaway passwords made up for these tests. They protect nothing.
const PASSWORD = "synthetic test password 1";
const CHEAP = { N: 16384, r: 8, p: 1 };

describe("hashPassword", () => {
  it("writes the parameters, a salt and the hash into one string", async () => {
    const hash = await hashPassword(PASSWORD, CHEAP);
    const parts = hash.split("$");
    expect(parts.slice(0, 4)).toEqual(["scrypt", "16384", "8", "1"]);
    expect(Buffer.from(parts[4] ?? "", "base64")).toHaveLength(16);
    expect(Buffer.from(parts[5] ?? "", "base64")).toHaveLength(32);
  });

  it("uses a new random salt every time", async () => {
    const [a, b] = [await hashPassword(PASSWORD, CHEAP), await hashPassword(PASSWORD, CHEAP)];
    expect(a).not.toBe(b);
  });

  it("uses the default cost when none is given, and a given salt when there is one", async () => {
    const salt = randomBytes(16);
    const hash = await hashPassword(PASSWORD, undefined, salt);
    expect(
      hash.startsWith(`scrypt$${DEFAULT_PARAMS.N}$${DEFAULT_PARAMS.r}$${DEFAULT_PARAMS.p}$`),
    ).toBe(true);
    expect(hash).toBe(await hashPassword(PASSWORD, DEFAULT_PARAMS, salt));
  });

  it("refuses a cost that is too weak or too heavy", async () => {
    for (const params of [
      { N: 1024, r: 8, p: 1 },
      { N: 20000, r: 8, p: 1 },
      { N: 16384, r: 0, p: 1 },
      { N: 16384, r: 8, p: 0 },
      { N: 1 << 20, r: 8, p: 1 },
    ]) {
      await expect(hashPassword(PASSWORD, params)).rejects.toThrow("not allowed");
    }
  });
});

describe("verifyPassword", () => {
  it("says yes to the right password and no to any other", async () => {
    const hash = await hashPassword(PASSWORD, CHEAP);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword(`${PASSWORD} `, hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("reads the cost from the string, so an older hash still checks after the default rises", async () => {
    const old = await hashPassword(PASSWORD, CHEAP);
    const newer = await hashPassword(PASSWORD, { N: 32768, r: 8, p: 2 });
    expect(await verifyPassword(PASSWORD, old)).toBe(true);
    expect(await verifyPassword(PASSWORD, newer)).toBe(true);
  });

  it("treats the same text typed in a different Unicode form as the same password", async () => {
    const hash = await hashPassword("café secret phrase", CHEAP);
    expect(await verifyPassword("café secret phrase", hash)).toBe(true);
  });

  it("says no, without throwing, to a stored value that is not a hash", async () => {
    expect(await verifyPassword(PASSWORD, "")).toBe(false);
    expect(await verifyPassword(PASSWORD, "plain text")).toBe(false);
  });

  it("refuses a password longer than the limit before doing any work", async () => {
    const hash = await hashPassword("a".repeat(MAX_PASSWORD_LENGTH + 1), CHEAP);
    expect(await verifyPassword("a".repeat(MAX_PASSWORD_LENGTH + 1), hash)).toBe(false);
  });
});

describe("parseHash", () => {
  it("reads a good hash", async () => {
    const parsed = parseHash(await hashPassword(PASSWORD, CHEAP));
    expect(parsed).toMatchObject(CHEAP);
    expect(parsed?.salt).toHaveLength(16);
  });

  it("rejects the wrong shape, a short salt, a short key and unsafe costs", async () => {
    const good = (await hashPassword(PASSWORD, CHEAP)).split("$");
    const make = (parts: string[]) => parts.join("$");
    const short = Buffer.alloc(8).toString("base64");
    expect(parseHash("")).toBeNull();
    expect(parseHash(make(["bcrypt", ...good.slice(1)]))).toBeNull();
    expect(parseHash(make([...good.slice(0, 4), short, good[5] ?? ""]))).toBeNull();
    expect(parseHash(make([...good.slice(0, 5), short]))).toBeNull();
    expect(parseHash(make(["scrypt", "1024", "8", "1", good[4] ?? "", good[5] ?? ""]))).toBeNull();
    expect(parseHash(make(["scrypt", "16384", "8", "1", "!!!", good[5] ?? ""]))).toBeNull();
    expect(
      parseHash(make(["scrypt", "16384", "1000", "1", good[4] ?? "", good[5] ?? ""])),
    ).toBeNull();
  });
});

describe("verifyAgainstNobody", () => {
  it("always says no, even to the password it was last given", async () => {
    expect(await verifyAgainstNobody(PASSWORD)).toBe(false);
    expect(await verifyAgainstNobody(PASSWORD)).toBe(false);
  });

  it("does about the same work as a real check", async () => {
    const hash = await hashPassword(PASSWORD);
    const time = async (run: () => Promise<unknown>) => {
      const start = performance.now();
      await run();
      return performance.now() - start;
    };
    await verifyAgainstNobody(PASSWORD); // warm up: makes the stand-in hash once
    const real = await time(() => verifyPassword("wrong password here", hash));
    const nobody = await time(() => verifyAgainstNobody("wrong password here"));
    expect(nobody).toBeGreaterThan(real / 4);
    expect(nobody).toBeLessThan(real * 4);
  });
});
