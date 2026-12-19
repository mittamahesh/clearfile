import { afterEach, describe, expect, it } from "vitest";
import { passwordEnv, TEST_PASSWORD, TEST_SECRET } from "../test-support/auth-fixtures";
import { type AuthConfig, readAuthConfig } from "./config";
import { attemptLogin, loginThrottle, resetLoginThrottle, WRONG_LOGIN } from "./login";
import { verifySession } from "./session";
import { addressKey, createThrottle, emailKey } from "./throttle";

const NOW = Date.UTC(2026, 12 - 1, 19, 9, 0, 0);
const config = readAuthConfig(passwordEnv()) as Extract<AuthConfig, { mode: "password" }>;

const attempt = (overrides: Partial<Parameters<typeof attemptLogin>[0]> = {}) =>
  attemptLogin({
    config,
    throttle: createThrottle(),
    now: NOW,
    address: null,
    email: "pat@example.test",
    password: TEST_PASSWORD,
    ...overrides,
  });

afterEach(() => resetLoginThrottle());

describe("attemptLogin", () => {
  it("signs in with the right email and password, ignoring the case of the email", async () => {
    const result = await attempt({ email: " PAT@Example.test " });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session).toMatchObject({
      email: "pat@example.test",
      role: "processor",
      name: "Pat Example",
    });
    expect(verifySession(result.token, TEST_SECRET, NOW)).toEqual(result.session.payload);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await attempt({ password: "not the password at all" });
    const unknown = await attempt({ email: "nobody@example.test" });
    expect(wrong).toMatchObject({ ok: false, reason: "wrong" });
    expect(unknown).toMatchObject({ ok: false, reason: "wrong" });
    expect(WRONG_LOGIN).toBe("That email and password did not match.");
  });

  it("takes about as long for an unknown email as for a wrong password", async () => {
    const time = async (run: () => Promise<unknown>) => {
      const start = performance.now();
      await run();
      return performance.now() - start;
    };
    await attempt({ email: "nobody@example.test" }); // warm up
    // One reading can be thrown off by a busy machine (a pause lands on one side only), so take
    // several, alternating, and compare their medians. A real difference (an unknown email that
    // skips the password check and answers at once) shows in every reading, so it still fails.
    const wrongRuns: number[] = [];
    const unknownRuns: number[] = [];
    for (let round = 0; round < 7; round += 1) {
      wrongRuns.push(await time(() => attempt({ password: "not the password at all" })));
      unknownRuns.push(
        await time(() =>
          attempt({ email: "nobody@example.test", password: "not the password at all" }),
        ),
      );
    }
    const median = (values: number[]): number =>
      [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
    const [wrong, unknown] = [median(wrongRuns), median(unknownRuns)];
    expect(unknown).toBeGreaterThan(wrong / 4);
    expect(unknown).toBeLessThan(wrong * 4);
  });

  it("blocks an email after five failures, and says so the same way for a known and an unknown email", async () => {
    const throttle = createThrottle();
    for (const email of ["pat@example.test", "nobody@example.test"]) {
      for (let i = 0; i < 5; i += 1) await attempt({ throttle, email, password: "wrong password" });
      const blocked = await attempt({ throttle, email, password: TEST_PASSWORD });
      expect(blocked).toMatchObject({ ok: false, reason: "throttled" });
    }
  });

  it("blocks a client address after five failures across different emails", async () => {
    const throttle = createThrottle();
    for (let i = 0; i < 5; i += 1) {
      await attempt({
        throttle,
        address: "203.0.113.9",
        email: `user${i}@example.test`,
        password: "wrong",
      });
    }
    const blocked = await attempt({ throttle, address: "203.0.113.9" });
    expect(blocked).toMatchObject({ ok: false, reason: "throttled" });
    expect(await attempt({ throttle, address: "203.0.113.10" })).toMatchObject({ ok: true });
  });

  it("counts nothing against an address when there is no trusted address", async () => {
    const throttle = createThrottle();
    await attempt({ throttle, password: "wrong" });
    expect(throttle.size()).toBe(1);
  });

  it("clears the email's count on success, but not the address's", async () => {
    const throttle = createThrottle();
    for (let i = 0; i < 3; i += 1)
      await attempt({ throttle, address: "203.0.113.9", password: "wrong" });
    expect(await attempt({ throttle, address: "203.0.113.9" })).toMatchObject({ ok: true });
    expect(throttle.isBlocked(emailKey("pat@example.test"), NOW)).toBe(false);
    for (let i = 0; i < 2; i += 1)
      await attempt({
        throttle,
        address: "203.0.113.9",
        email: "x@example.test",
        password: "wrong",
      });
    expect(throttle.isBlocked(addressKey("203.0.113.9"), NOW)).toBe(true);
  });

  it("does not run a password check for a blocked email", async () => {
    const throttle = createThrottle({ max: 1 });
    await attempt({ throttle, password: "wrong" });
    const start = performance.now();
    await attempt({ throttle });
    expect(performance.now() - start).toBeLessThan(20);
  });

  it("returns a fingerprint of the email, never the email", async () => {
    const result = await attempt({ email: "nobody@example.test", password: "wrong" });
    expect(result).toMatchObject({ fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(result)).not.toContain("nobody");
  });
});

describe("loginThrottle", () => {
  it("is one shared throttle until it is reset", () => {
    expect(loginThrottle()).toBe(loginThrottle());
    const first = loginThrottle();
    resetLoginThrottle();
    expect(loginThrottle()).not.toBe(first);
  });
});

describe("attemptLogin with a lookup of its own", () => {
  const pat = config.users[0];
  if (pat === undefined) throw new Error("fixture");

  it("signs in a person the lookup finds, and runs the dummy check for one it does not", async () => {
    const lookup = async (email: string) =>
      email === "saved@example.test" ? { ...pat, email } : undefined;
    expect((await attempt({ email: "saved@example.test", lookup })).ok).toBe(true);
    expect(await attempt({ email: "pat@example.test", lookup })).toMatchObject({
      ok: false,
      reason: "wrong",
    });
  });

  it("is throttled before the lookup is asked, so a blocked email costs the database nothing", async () => {
    const throttle = createThrottle({ max: 1 });
    throttle.recordFailure(emailKey("pat@example.test"), NOW);
    let asked = 0;
    const lookup = async () => {
      asked += 1;
      return pat;
    };
    expect(await attempt({ throttle, lookup })).toMatchObject({ ok: false, reason: "throttled" });
    expect(asked).toBe(0);
  });

  it("starts the session no earlier than the moment the person's older sessions stopped counting", async () => {
    const lookup = async () => ({ ...pat, validFrom: NOW + 5_000 });
    const result = await attempt({ lookup });
    expect(result.ok && result.session.payload.issuedAt).toBe(NOW + 5_000);
    const past = await attempt({ lookup: async () => ({ ...pat, validFrom: NOW - 5_000 }) });
    expect(past.ok && past.session.payload.issuedAt).toBe(NOW);
  });
});
