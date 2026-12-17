import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type ReconciliationInput, reconcileTrustAccount } from "./reconciliation";

const balanced: ReconciliationInput = {
  bankBalanceCents: 1_050_000,
  bookBalanceCents: 1_000_000,
  clientLedgers: [
    { clientId: "client-a", balanceCents: 600_000 },
    { clientId: "client-b", balanceCents: 400_000 },
  ],
  outstandingItems: [
    { id: "chk-101", kind: "outstanding-check", cents: 80_000 },
    { id: "dep-7", kind: "deposit-in-transit", cents: 30_000 },
  ],
};

function reconcile(input: ReconciliationInput) {
  const result = reconcileTrustAccount(input);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe("reconcileTrustAccount", () => {
  it("balances when adjusted bank, book and client total all match", () => {
    // 1,050,000 + 30,000 - 80,000 = 1,000,000
    const report = reconcile(balanced);
    expect(report).toMatchObject({
      balanced: true,
      adjustedBankCents: 1_000_000,
      bookCents: 1_000_000,
      clientTotalCents: 1_000_000,
      differences: { bankVsBook: 0, bankVsClients: 0, bookVsClients: 0 },
      disagreeingPairs: [],
      oddOneOut: null,
      negativeClientIds: [],
    });
  });

  it("names the bank as the odd one out when only the bank is off", () => {
    const report = reconcile({ ...balanced, bankBalanceCents: 1_050_100 });
    expect(report.balanced).toBe(false);
    expect(report.differences).toEqual({ bankVsBook: 100, bankVsClients: 100, bookVsClients: 0 });
    expect(report.disagreeingPairs).toEqual(["bank-vs-book", "bank-vs-clients"]);
    expect(report.oddOneOut).toBe("bank");
  });

  it("names the books as the odd one out when only the book is off", () => {
    const report = reconcile({ ...balanced, bookBalanceCents: 999_000 });
    expect(report.differences).toEqual({
      bankVsBook: 1000,
      bankVsClients: 0,
      bookVsClients: -1000,
    });
    expect(report.disagreeingPairs).toEqual(["bank-vs-book", "book-vs-clients"]);
    expect(report.oddOneOut).toBe("book");
  });

  it("names the client ledgers as the odd one out when only they are off", () => {
    const report = reconcile({
      ...balanced,
      clientLedgers: [
        { clientId: "client-a", balanceCents: 600_000 },
        { clientId: "client-b", balanceCents: 399_500 },
      ],
    });
    expect(report.differences).toEqual({ bankVsBook: 0, bankVsClients: 500, bookVsClients: 500 });
    expect(report.disagreeingPairs).toEqual(["bank-vs-clients", "book-vs-clients"]);
    expect(report.oddOneOut).toBe("clients");
  });

  it("names no single culprit when all three differ", () => {
    const report = reconcile({
      ...balanced,
      bankBalanceCents: 1_050_100,
      bookBalanceCents: 999_000,
    });
    expect(report.disagreeingPairs).toEqual(["bank-vs-book", "bank-vs-clients", "book-vs-clients"]);
    expect(report.oddOneOut).toBeNull();
  });

  it("reports a client ledger below zero even when the numbers match", () => {
    const report = reconcile({
      ...balanced,
      clientLedgers: [
        { clientId: "client-a", balanceCents: 1_100_000 },
        { clientId: "client-b", balanceCents: -100_000 },
      ],
    });
    expect(report.balanced).toBe(true);
    expect(report.negativeClientIds).toEqual(["client-b"]);
  });

  it("handles an account with nothing in it", () => {
    const report = reconcile({
      bankBalanceCents: 0,
      bookBalanceCents: 0,
      clientLedgers: [],
      outstandingItems: [],
    });
    expect(report.balanced).toBe(true);
  });

  it("refuses unusable input instead of adjusting it", () => {
    const item = { id: "i", kind: "outstanding-check" as const, cents: 5 };
    const cases: [Partial<ReconciliationInput>, string][] = [
      [{ bankBalanceCents: 1.5 }, "invalid-cents"],
      [{ bookBalanceCents: Number.NaN }, "invalid-cents"],
      [{ clientLedgers: [{ clientId: "a", balanceCents: 0.1 }] }, "invalid-cents"],
      [{ outstandingItems: [{ ...item, cents: 0 }] }, "invalid-item"],
      [{ outstandingItems: [{ ...item, cents: -5 }] }, "invalid-item"],
      [{ outstandingItems: [{ ...item, cents: 1.5 }] }, "invalid-item"],
      [{ outstandingItems: [{ ...item, id: "" }] }, "invalid-item"],
      [{ outstandingItems: [{ ...item, kind: "other" as never }] }, "invalid-item"],
      [{ outstandingItems: [item, item] }, "duplicate-id"],
      [{ clientLedgers: [{ clientId: "", balanceCents: 0 }] }, "invalid-item"],
      [
        {
          clientLedgers: [
            { clientId: "a", balanceCents: 0 },
            { clientId: "a", balanceCents: 0 },
          ],
        },
        "duplicate-id",
      ],
      [
        { bankBalanceCents: 3_000_000_000_000_000, bookBalanceCents: 2_000_000_000_000_000 },
        "out-of-range",
      ],
    ];
    for (const [patch, reason] of cases) {
      expect(reconcileTrustAccount({ ...balanced, ...patch })).toEqual({ ok: false, reason });
    }
  });

  it("is balanced exactly when the three numbers are equal", () => {
    const amount = fc.integer({ min: -1_000_000, max: 1_000_000 });
    fc.assert(
      fc.property(amount, amount, amount, (deposit, check, clientTotal) => {
        fc.pre(deposit > 0 && check > 0);
        const bank = clientTotal - deposit + check;
        const input: ReconciliationInput = {
          bankBalanceCents: bank,
          bookBalanceCents: clientTotal,
          clientLedgers: [{ clientId: "only", balanceCents: clientTotal }],
          outstandingItems: [
            { id: "d", kind: "deposit-in-transit", cents: deposit },
            { id: "c", kind: "outstanding-check", cents: check },
          ],
        };
        expect(reconcile(input).balanced).toBe(true);
      }),
    );
  });

  it("balanced iff adjusted bank = book = client total, and differences are exact", () => {
    const amount = fc.integer({ min: -1000, max: 1000 });
    fc.assert(
      fc.property(amount, amount, fc.array(amount, { maxLength: 5 }), (bank, book, ledgers) => {
        const input: ReconciliationInput = {
          bankBalanceCents: bank,
          bookBalanceCents: book,
          clientLedgers: ledgers.map((balanceCents, i) => ({ clientId: `c${i}`, balanceCents })),
          outstandingItems: [],
        };
        const report = reconcile(input);
        const clients = ledgers.reduce((a, b) => a + b, 0);
        expect(report.balanced).toBe(bank === book && book === clients);
        expect(report.differences.bankVsBook).toBe(bank - book);
        expect(report.differences.bankVsClients).toBe(bank - clients);
        expect(report.differences.bookVsClients).toBe(book - clients);
        expect(report.disagreeingPairs.length === 0).toBe(report.balanced);
        expect(report.oddOneOut === null || report.disagreeingPairs.length === 2).toBe(true);
      }),
    );
  });
});
