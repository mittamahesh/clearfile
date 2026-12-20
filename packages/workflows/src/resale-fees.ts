import { parseMoney, sumCents } from "@clearfile/rules";
import type { FeeFact } from "./resale-facts";

export type FeeRow = {
  id: string;
  amountCents: number | null;
  description: string | null;
  payee: string | null;
};

export type TransferFees = {
  rows: FeeRow[];
  /** The total in cents, only when every itemised amount was read. Never a partial sum. */
  totalCents: number | null;
  /** Why there is no total, in plain words. Null when there is one. */
  reason: string | null;
};

/**
 * Adds up the itemised transfer fees, in whole cents, only when every one of them has an amount
 * that was read (two reads agreed) or entered. One missing amount, or none at all, gives no total:
 * a sum of what was read would look like the whole bill.
 */
export function transferFeeTotal(fees: readonly FeeFact[]): TransferFees {
  const rows: FeeRow[] = fees.map((fee) => {
    const parsed = fee.amount.value === null ? null : parseMoney(fee.amount.value);
    return {
      id: fee.id,
      amountCents: parsed?.ok ? parsed.value : null,
      description: fee.description.value,
      payee: fee.payee.value,
    };
  });
  const none = (reason: string): TransferFees => ({
    rows,
    totalCents: null,
    reason,
  });
  if (rows.length === 0) return none("No itemised fees were read, so there is no total.");
  const missing = rows.filter((row) => row.amountCents === null).length;
  if (missing > 0) {
    return none(
      `${missing} of ${rows.length} fee amounts were not read, so there is no total. Enter them or ask for the fees in writing.`,
    );
  }
  const sum = sumCents(rows.map((row) => row.amountCents as number));
  if (!sum.ok) return none("The fees are too large to add up. Check the amounts.");
  return { rows, totalCents: sum.value, reason: null };
}
