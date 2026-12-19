/**
 * Turns the ledger into JSON that Postgres jsonb keeps exactly. jsonb reorders object keys (short
 * keys first, then alphabetical), and the ledger's key order is meaningful (the order mail arrived,
 * the order fields are shown), so every object with two or more keys is written as an ordered list
 * of [key, value] pairs under one reserved key. Anything JSON would change quietly is refused
 * instead: Dates, Maps and Sets, class instances, non-finite numbers, holes and undefined in lists,
 * and cycles. An object property that is `undefined` is dropped, which reads back as missing.
 */
export const ENTRIES = "$entries";

export class SnapshotEncodeError extends Error {
  constructor(path: string, why: string) {
    super(`The workspace cannot be saved: ${path} ${why}.`);
    this.name = "SnapshotEncodeError";
  }
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const isCents = (key: string): boolean => /cents$/i.test(key);

function encodeNumber(value: number, path: string, key: string | undefined): number {
  if (!Number.isFinite(value)) throw new SnapshotEncodeError(path, "is not a finite number");
  if (key !== undefined && isCents(key) && !Number.isSafeInteger(value)) {
    throw new SnapshotEncodeError(path, "is money but not a whole number of cents");
  }
  // JSON writes -0 as 0. Say so here rather than let it happen out of sight.
  return Object.is(value, -0) ? 0 : value;
}

export function encodeLedger(value: unknown, path = "ledger"): Json {
  const seen = new Set<object>();
  const walk = (node: unknown, at: string, name: string | undefined): Json => {
    if (node === null || typeof node === "boolean" || typeof node === "string") return node;
    if (typeof node === "number") return encodeNumber(node, at, name);
    if (typeof node !== "object") throw new SnapshotEncodeError(at, `is a ${typeof node}`);
    if (seen.has(node)) throw new SnapshotEncodeError(at, "refers back to itself");
    seen.add(node);
    try {
      if (Array.isArray(node)) {
        return Array.from({ length: node.length }, (_, i) => {
          if (!(i in node) || node[i] === undefined) {
            throw new SnapshotEncodeError(`${at}[${i}]`, "is empty");
          }
          return walk(node[i], `${at}[${i}]`, name);
        });
      }
      const proto = Object.getPrototypeOf(node);
      if (proto !== Object.prototype && proto !== null) {
        throw new SnapshotEncodeError(at, "is not a plain object");
      }
      const entries = Object.entries(node).filter(([, v]) => v !== undefined);
      if (entries.some(([k]) => k === ENTRIES)) {
        throw new SnapshotEncodeError(at, `uses the reserved key ${ENTRIES}`);
      }
      const pairs = entries.map(([k, v]): Json => [k, walk(v, `${at}.${k}`, k)]);
      return entries.length < 2
        ? Object.fromEntries(pairs as [string, Json][])
        : { [ENTRIES]: pairs };
    } finally {
      seen.delete(node);
    }
  };
  return walk(value, path, undefined);
}

export function decodeLedger(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeLedger);
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  const pairs = record[ENTRIES];
  const list: Array<[string, unknown]> = Array.isArray(pairs)
    ? (pairs as Array<[string, unknown]>)
    : Object.entries(record);
  // fromEntries defines each key as plain data, so a key like "__proto__" cannot change a prototype.
  return Object.fromEntries(list.map(([k, v]) => [k, decodeLedger(v)]));
}
