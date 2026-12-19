import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeLedger, ENTRIES, encodeLedger, SnapshotEncodeError } from "./snapshot-codec";

/** What Postgres jsonb does to objects: short keys first, then alphabetical. Everything else stays. */
function asJsonb(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(asJsonb);
  if (typeof value !== "object" || value === null) return value;
  const keys = Object.keys(value).sort(
    (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0),
  );
  return Object.fromEntries(keys.map((k) => [k, asJsonb((value as Record<string, unknown>)[k])]));
}

/** [1, <empty>, 3]: a list with a missing slot, which JSON would turn into null. */
function withHole(): number[] {
  const list = new Array<number>(3);
  list[0] = 1;
  list[2] = 3;
  return list;
}

const key = fc
  .string({ maxLength: 6 })
  .filter((k) => k !== ENTRIES && !/cents$/i.test(k) && k !== "__proto__");

const value: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  leaf: fc.oneof(
    fc.constant(null),
    fc.boolean(),
    fc.string({ maxLength: 12 }),
    fc.integer(),
    fc.double({ noNaN: true, noDefaultInfinity: true }).filter((n) => !Object.is(n, -0)),
  ),
  node: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    tie("leaf"),
    fc.array(tie("node"), { maxLength: 4 }),
    fc.dictionary(key, tie("node"), { maxKeys: 5 }),
  ),
})).node;

describe("encodeLedger and decodeLedger", () => {
  it("round trips any plain data exactly, key order included, even through jsonb's reordering", () => {
    fc.assert(
      fc.property(value, (original) => {
        const encoded = encodeLedger(original);
        const stored = asJsonb(JSON.parse(JSON.stringify(encoded)));
        const back = decodeLedger(stored);
        expect(JSON.stringify(back)).toBe(JSON.stringify(original));
        expect(back).toEqual(original);
      }),
      { numRuns: 300 },
    );
  });

  it("keeps the order of an object's keys when jsonb would have changed it", () => {
    const original = { zebra: 1, b: 2, aardvark: { second: true, first: false } };
    const stored = asJsonb(JSON.parse(JSON.stringify(encodeLedger(original))));
    expect(Object.keys(decodeLedger(stored) as object)).toEqual(["zebra", "b", "aardvark"]);
    // Without the encoding the same trip scrambles them, which is why it exists.
    expect(Object.keys(asJsonb(original) as object)).toEqual(["b", "zebra", "aardvark"]);
  });

  it("writes an object with fewer than two keys as it is", () => {
    expect(encodeLedger({})).toEqual({});
    expect(encodeLedger({ only: 1 })).toEqual({ only: 1 });
    expect(encodeLedger({ a: 1, b: 2 })).toEqual({
      [ENTRIES]: [
        ["a", 1],
        ["b", 2],
      ],
    });
  });

  it("drops a property that is undefined, so it reads back as missing", () => {
    const encoded = encodeLedger({ kept: 1, gone: undefined, other: 2 });
    const back = decodeLedger(encoded) as Record<string, unknown>;
    expect("gone" in back).toBe(false);
    expect(Object.keys(back)).toEqual(["kept", "other"]);
    expect(encodeLedger({ only: undefined })).toEqual({});
  });

  it("turns -0 into 0, the way JSON would, and says so in its own code", () => {
    expect(Object.is(decodeLedger(encodeLedger({ n: -0 })) as never, -0)).toBe(false);
    expect((decodeLedger(encodeLedger({ n: -0, m: 1 })) as { n: number }).n).toBe(0);
    expect(Object.is((decodeLedger(encodeLedger({ n: -0, m: 1 })) as { n: number }).n, 0)).toBe(
      true,
    );
  });

  it("keeps a key named __proto__ as plain data", () => {
    const original = Object.fromEntries([
      ["__proto__", { x: 1 }],
      ["b", 2],
    ]);
    const back = decodeLedger(JSON.parse(JSON.stringify(encodeLedger(original)))) as object;
    expect(Object.keys(back)).toEqual(["__proto__", "b"]);
    expect(Object.getPrototypeOf(back)).toBe(Object.prototype);
  });

  it.each([
    ["a Date", { at: new Date(0) }, "ledger.at"],
    ["a Map", { m: new Map([["a", 1]]) }, "ledger.m"],
    ["a Set", { s: new Set([1]) }, "ledger.s"],
    ["a class instance", { c: new (class Thing {})() }, "ledger.c"],
    ["NaN", { n: Number.NaN }, "ledger.n"],
    ["Infinity", { list: [1, Number.POSITIVE_INFINITY] }, "ledger.list[1]"],
    ["a function", { f: () => 1 }, "ledger.f"],
    ["a bigint", { b: 10n }, "ledger.b"],
    ["a symbol", { s: Symbol("x") }, "ledger.s"],
    ["undefined in a list", { list: [1, undefined] }, "ledger.list[1]"],
    ["a hole in a list", { list: withHole() }, "ledger.list[1]"],
    ["the reserved key", { [ENTRIES]: 1 }, "ledger"],
    ["a fractional amount of cents", { totalCents: 10.5 }, "ledger.totalCents"],
    [
      "cents as text-like number keys inside lists",
      { items: [{ cents: 0.1 }] },
      "ledger.items[0].cents",
    ],
  ])("refuses %s, naming where", (_what, data, where) => {
    expect(() => encodeLedger(data)).toThrow(SnapshotEncodeError);
    expect(() => encodeLedger(data)).toThrow(where);
  });

  it("refuses a value that refers back to itself, but not one used twice", () => {
    const loop: Record<string, unknown> = { a: 1 };
    loop.self = loop;
    expect(() => encodeLedger(loop)).toThrow("refers back to itself");
    const shared = { x: 1, y: 2 };
    expect(decodeLedger(encodeLedger({ one: shared, two: shared }))).toEqual({
      one: shared,
      two: shared,
    });
  });

  it("accepts whole cents, including null for unknown, and zero", () => {
    const data = { payoffCents: 123_456, noneCents: null, zeroCents: 0, negativeCents: -5 };
    expect(decodeLedger(encodeLedger(data))).toEqual(data);
  });

  it("passes a decoded value that is not an object through unchanged", () => {
    expect(decodeLedger(5)).toBe(5);
    expect(decodeLedger(null)).toBeNull();
    expect(decodeLedger("text")).toBe("text");
  });
});
