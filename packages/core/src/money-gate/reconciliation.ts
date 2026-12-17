import type { GateCheck, ReconciliationTotals } from "./types";

/** The bank, book and sub-ledger totals, in whole cents, must be identical. Unknown is held. */
export function checkReconciliation(totals: ReconciliationTotals): GateCheck {
  const name = "three-way-reconciliation";
  const values = [totals.bankCents, totals.bookCents, totals.subLedgerCents];
  if (values.some((v) => v === null)) {
    return { name, status: "held", detail: "A reconciliation total is unknown" };
  }
  if (!values.every((v) => Number.isSafeInteger(v))) {
    return { name, status: "fail", detail: "Reconciliation totals must be whole cents" };
  }
  const [bank, book, sub] = values as [number, number, number];
  if (bank !== book || book !== sub) {
    return {
      name,
      status: "fail",
      detail: `Totals do not balance: bank ${bank}, book ${book}, sub-ledger ${sub} (cents)`,
    };
  }
  return { name, status: "pass", detail: "Bank, book and sub-ledger totals balance" };
}
