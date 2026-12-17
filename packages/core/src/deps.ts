import { randomUUID } from "node:crypto";

/** Everything non-deterministic is injected so core stays pure and testable. */
export interface Deps {
  /** The current time as an ISO 8601 timestamp. */
  now(): string;
  /** A new unique id. */
  newId(): string;
}

/** The real clock and random ids. Used by the app, never by unit tests. */
export const systemDeps: Deps = {
  now: () => new Date().toISOString(),
  newId: () => randomUUID(),
};

/** A clock that always returns the same time, or steps forward when `advanceMs` is set. */
export function fixedClock(startIso: string, advanceMs = 0): () => string {
  let current = Date.parse(startIso);
  return () => {
    const value = new Date(current).toISOString();
    current += advanceMs;
    return value;
  };
}

/** Ids like `evt-1`, `evt-2` for tests and fixtures. */
export function sequentialIds(prefix: string): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${n}`;
  };
}

export function testDeps(startIso = "2026-03-02T09:00:00.000Z", prefix = "id"): Deps {
  return { now: fixedClock(startIso, 1000), newId: sequentialIds(prefix) };
}
