import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkReconciliation } from "./reconciliation";

describe("three-way-reconciliation", () => {
  it("passes when all three totals are equal", () => {
    expect(
      checkReconciliation({ bankCents: 100, bookCents: 100, subLedgerCents: 100 }).status,
    ).toBe("pass");
    expect(checkReconciliation({ bankCents: 0, bookCents: 0, subLedgerCents: 0 }).status).toBe(
      "pass",
    );
  });

  it("is held, not zero, when any total is unknown", () => {
    expect(checkReconciliation({ bankCents: null, bookCents: 0, subLedgerCents: 0 }).status).toBe(
      "held",
    );
    expect(checkReconciliation({ bankCents: 0, bookCents: null, subLedgerCents: 0 }).status).toBe(
      "held",
    );
    expect(checkReconciliation({ bankCents: 0, bookCents: 0, subLedgerCents: null }).status).toBe(
      "held",
    );
  });

  it("fails on non-integer totals", () => {
    expect(
      checkReconciliation({ bankCents: 100.5, bookCents: 100.5, subLedgerCents: 100.5 }).status,
    ).toBe("fail");
    expect(
      checkReconciliation({ bankCents: Number.NaN, bookCents: 1, subLedgerCents: 1 }).status,
    ).toBe("fail");
    expect(
      checkReconciliation({ bankCents: Infinity, bookCents: Infinity, subLedgerCents: Infinity })
        .status,
    ).toBe("fail");
  });

  it("fails when any pair differs, even by one cent", () => {
    const c = checkReconciliation({ bankCents: 100, bookCents: 100, subLedgerCents: 101 });
    expect(c.status).toBe("fail");
    expect(c.detail).toContain("sub-ledger 101");
    expect(checkReconciliation({ bankCents: 99, bookCents: 100, subLedgerCents: 100 }).status).toBe(
      "fail",
    );
  });

  it("property: passes exactly when the three whole-cent totals are equal", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -5, max: 5 }),
        fc.integer({ min: -5, max: 5 }),
        fc.integer({ min: -5, max: 5 }),
        (a, b, c) => {
          const status = checkReconciliation({
            bankCents: a,
            bookCents: b,
            subLedgerCents: c,
          }).status;
          return (status === "pass") === (a === b && b === c);
        },
      ),
    );
  });
});
