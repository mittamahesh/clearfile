import { createHash } from "node:crypto";

/** Sign-in failures allowed per window, for one email and for one client address. */
export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 15 * 60_000;
/** The most counters held at once. The oldest go first, so memory never grows without bound. */
export const MAX_COUNTERS = 5000;

type Counter = { failures: number; since: number };

export type Throttle = {
  /** True when this key has used up its failures in the current window. */
  isBlocked(key: string, now: number): boolean;
  recordFailure(key: string, now: number): void;
  clear(key: string): void;
  size(): number;
};

export function createThrottle(
  limits: { max?: number; windowMs?: number; capacity?: number } = {},
): Throttle {
  const { max = MAX_FAILURES, windowMs = FAILURE_WINDOW_MS, capacity = MAX_COUNTERS } = limits;
  const counters = new Map<string, Counter>();

  const live = (key: string, now: number): Counter | undefined => {
    const found = counters.get(key);
    if (found !== undefined && now - found.since >= windowMs) {
      counters.delete(key);
      return undefined;
    }
    return found;
  };

  const makeRoom = (now: number): void => {
    if (counters.size < capacity) return;
    for (const key of [...counters.keys()]) live(key, now);
    for (const key of [...counters.keys()]) {
      if (counters.size < capacity) break;
      counters.delete(key);
    }
  };

  return {
    isBlocked: (key, now) => (live(key, now)?.failures ?? 0) >= max,
    recordFailure(key, now) {
      const found = live(key, now);
      if (found !== undefined) {
        found.failures += 1;
        return;
      }
      makeRoom(now);
      counters.set(key, { failures: 1, since: now });
    },
    clear: (key) => void counters.delete(key),
    size: () => counters.size,
  };
}

/** A one-way fingerprint of an email: enough to tell attempts apart, never the address itself. */
export const emailFingerprint = (email: string): string =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

export const emailKey = (email: string): string => `email:${emailFingerprint(email)}`;

export const addressKey = (address: string): string => `ip:${address}`;

/**
 * The client address, only from a proxy we were told to trust. `TRUST_PROXY=1` means one trusted
 * proxy sits in front: it adds the address it saw to the END of X-Forwarded-For, so that last entry
 * is the one to believe. Entries further left are whatever the client chose to send. `TRUST_PROXY=2`
 * means two proxies, and so on. Without TRUST_PROXY there is no address we can believe (the
 * framework does not expose the socket), so there is no per-address counter.
 */
export function clientAddress(
  forwardedFor: string | null | undefined,
  trustProxy: string | undefined,
): string | null {
  const hops = Number(trustProxy);
  if (!Number.isInteger(hops) || hops < 1 || hops > 10) return null;
  const entries = (forwardedFor ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  const chosen = entries[Math.max(0, entries.length - hops)];
  return chosen === undefined || chosen.length > 100 ? null : chosen;
}
