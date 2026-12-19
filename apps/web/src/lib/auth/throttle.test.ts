import { describe, expect, it } from "vitest";
import {
  addressKey,
  clientAddress,
  createThrottle,
  emailFingerprint,
  emailKey,
  FAILURE_WINDOW_MS,
  MAX_FAILURES,
} from "./throttle";

const T0 = 1_000_000;

describe("createThrottle", () => {
  it("blocks a key after five failures and not before", () => {
    const throttle = createThrottle();
    for (let i = 0; i < MAX_FAILURES - 1; i += 1) throttle.recordFailure("k", T0 + i);
    expect(throttle.isBlocked("k", T0 + 10)).toBe(false);
    throttle.recordFailure("k", T0 + 11);
    expect(throttle.isBlocked("k", T0 + 12)).toBe(true);
    expect(throttle.isBlocked("other", T0 + 12)).toBe(false);
  });

  it("lets a key try again once the 15 minutes are over", () => {
    const throttle = createThrottle();
    for (let i = 0; i < MAX_FAILURES; i += 1) throttle.recordFailure("k", T0);
    expect(throttle.isBlocked("k", T0 + FAILURE_WINDOW_MS - 1)).toBe(true);
    expect(throttle.isBlocked("k", T0 + FAILURE_WINDOW_MS)).toBe(false);
    throttle.recordFailure("k", T0 + FAILURE_WINDOW_MS + 1);
    expect(throttle.isBlocked("k", T0 + FAILURE_WINDOW_MS + 2)).toBe(false);
    expect(throttle.size()).toBe(1);
  });

  it("forgets a key when told to (a success)", () => {
    const throttle = createThrottle();
    for (let i = 0; i < MAX_FAILURES; i += 1) throttle.recordFailure("k", T0);
    throttle.clear("k");
    expect(throttle.isBlocked("k", T0)).toBe(false);
    expect(throttle.size()).toBe(0);
  });

  it("holds a bounded number of counters, dropping expired ones first and then the oldest", () => {
    const throttle = createThrottle({ capacity: 3, windowMs: 1000 });
    throttle.recordFailure("a", T0);
    throttle.recordFailure("b", T0 + 10);
    throttle.recordFailure("c", T0 + 20);
    throttle.recordFailure("d", T0 + 30); // full: the oldest ("a") is dropped
    expect(throttle.size()).toBe(3);
    expect(throttle.isBlocked("a", T0 + 40)).toBe(false);
    for (let i = 0; i < 5; i += 1) throttle.recordFailure("d", T0 + 40);
    expect(throttle.isBlocked("d", T0 + 41)).toBe(true);
    throttle.recordFailure("e", T0 + 1500); // everything older has expired, so there is room
    expect(throttle.size()).toBe(1);
  });

  it("never grows past its capacity however many keys arrive", () => {
    const throttle = createThrottle({ capacity: 50 });
    for (let i = 0; i < 500; i += 1) throttle.recordFailure(`k${i}`, T0 + i);
    expect(throttle.size()).toBeLessThanOrEqual(50);
  });

  it("accepts a different limit and window", () => {
    const throttle = createThrottle({ max: 1, windowMs: 10 });
    throttle.recordFailure("k", T0);
    expect(throttle.isBlocked("k", T0 + 5)).toBe(true);
    expect(throttle.isBlocked("k", T0 + 10)).toBe(false);
  });
});

describe("keys", () => {
  it("hashes the email, ignoring case and spaces, so the address is never kept as text", () => {
    expect(emailKey(" Pat@Example.test ")).toBe(emailKey("pat@example.test"));
    expect(emailKey("pat@example.test")).not.toContain("pat");
    expect(emailFingerprint("pat@example.test")).toMatch(/^[0-9a-f]{64}$/);
    expect(emailKey("a@example.test")).not.toBe(emailKey("b@example.test"));
    expect(addressKey("203.0.113.9")).toBe("ip:203.0.113.9");
  });
});

describe("clientAddress", () => {
  it("is nobody unless a proxy is trusted", () => {
    for (const trust of [undefined, "", "0", "true", "yes", "-1", "1.5", "11"]) {
      expect(clientAddress("203.0.113.9", trust), String(trust)).toBeNull();
    }
  });

  it("with one trusted proxy takes the last entry, which that proxy added", () => {
    expect(clientAddress("203.0.113.9", "1")).toBe("203.0.113.9");
    expect(clientAddress("6.6.6.6, 203.0.113.9", "1")).toBe("203.0.113.9");
    expect(clientAddress("1.1.1.1, 6.6.6.6,203.0.113.9 ", "1")).toBe("203.0.113.9");
  });

  it("with two trusted proxies takes the second from the end, and the first if there are fewer", () => {
    expect(clientAddress("6.6.6.6, 203.0.113.9, 10.0.0.2", "2")).toBe("203.0.113.9");
    expect(clientAddress("203.0.113.9", "2")).toBe("203.0.113.9");
  });

  it("is nobody when the header is missing, empty or silly", () => {
    expect(clientAddress(null, "1")).toBeNull();
    expect(clientAddress(undefined, "1")).toBeNull();
    expect(clientAddress(" , ", "1")).toBeNull();
    expect(clientAddress("x".repeat(101), "1")).toBeNull();
  });
});
