import { type Cents, isCents, type MoneyError } from "./money";
import { err, ok, type Result } from "./result";

/**
 * An item that explains why the bank statement and the books differ for a
 * while: a deposit the bank has not credited yet, or a check the bank has not
 * paid yet. Amounts are positive cents.
 */
export type OutstandingItem = {
  id: string;
  kind: "deposit-in-transit" | "outstanding-check";
  cents: Cents;
};

export type ClientLedger = { clientId: string; balanceCents: Cents };

export type ReconciliationInput = {
  /** Balance on the bank statement. */
  bankBalanceCents: Cents;
  /** Balance in the firm's trust account ledger (the check register). */
  bookBalanceCents: Cents;
  /** One ledger per client; their total must equal the book balance. */
  clientLedgers: readonly ClientLedger[];
  outstandingItems: readonly OutstandingItem[];
};

export type ReconciliationPair = "bank-vs-book" | "bank-vs-clients" | "book-vs-clients";

export type ReconciliationReport = {
  /** True only when the three numbers are exactly equal. */
  balanced: boolean;
  /** Bank balance plus deposits in transit minus outstanding checks. */
  adjustedBankCents: Cents;
  bookCents: Cents;
  clientTotalCents: Cents;
  /** First named minus second named: positive means the first is higher. */
  differences: { bankVsBook: Cents; bankVsClients: Cents; bookVsClients: Cents };
  /** The pairs that do not agree. Empty when balanced. */
  disagreeingPairs: ReconciliationPair[];
  /** If exactly one number differs from the other two, which one; otherwise null. */
  oddOneOut: "bank" | "book" | "clients" | null;
  /** Clients whose ledger is below zero, which is never allowed in a trust account. */
  negativeClientIds: string[];
};

export type ReconciliationError = MoneyError | "invalid-item" | "duplicate-id";

/** Keeps every sum below inside the safe-integer range ($40 trillion in cents, all figures added up). */
const MAX_TOTAL_CENTS = 4_000_000_000_000_000;

function check(input: ReconciliationInput): ReconciliationError | null {
  let magnitude = 0;
  const amounts = [input.bankBalanceCents, input.bookBalanceCents];
  amounts.push(...input.clientLedgers.map((l) => l.balanceCents));
  for (const amount of amounts) {
    if (!isCents(amount)) return "invalid-cents";
    magnitude += Math.abs(amount);
  }
  const itemIds = new Set<string>();
  for (const item of input.outstandingItems) {
    const kindOk = item.kind === "deposit-in-transit" || item.kind === "outstanding-check";
    if (!kindOk || !isCents(item.cents) || item.cents <= 0 || item.id === "") return "invalid-item";
    if (itemIds.has(item.id)) return "duplicate-id";
    itemIds.add(item.id);
    magnitude += item.cents;
  }
  const clientIds = new Set<string>();
  for (const ledger of input.clientLedgers) {
    if (ledger.clientId === "") return "invalid-item";
    if (clientIds.has(ledger.clientId)) return "duplicate-id";
    clientIds.add(ledger.clientId);
  }
  return magnitude > MAX_TOTAL_CENTS ? "out-of-range" : null;
}

const total = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0);

/**
 * Three-way reconciliation of a trust account: the bank balance (adjusted for
 * outstanding items), the book balance, and the sum of every client ledger
 * must all be the same number. Reports the exact differences and which pairs
 * disagree. It never adjusts or plugs a figure to force a match.
 */
export function reconcileTrustAccount(
  input: ReconciliationInput,
): Result<ReconciliationReport, ReconciliationError> {
  const problem = check(input);
  if (problem) return err(problem);
  const items = input.outstandingItems;
  const deposits = total(items.filter((i) => i.kind === "deposit-in-transit").map((i) => i.cents));
  const checks = total(items.filter((i) => i.kind === "outstanding-check").map((i) => i.cents));
  const bank = input.bankBalanceCents + deposits - checks;
  const book = input.bookBalanceCents;
  const clients = total(input.clientLedgers.map((l) => l.balanceCents));
  const bankVsBook = bank - book;
  const bankVsClients = bank - clients;
  const bookVsClients = book - clients;

  const disagreeingPairs: ReconciliationPair[] = [];
  if (bankVsBook !== 0) disagreeingPairs.push("bank-vs-book");
  if (bankVsClients !== 0) disagreeingPairs.push("bank-vs-clients");
  if (bookVsClients !== 0) disagreeingPairs.push("book-vs-clients");

  let oddOneOut: ReconciliationReport["oddOneOut"] = null;
  if (disagreeingPairs.length === 2) {
    if (bankVsBook === 0) oddOneOut = "clients";
    else oddOneOut = bankVsClients === 0 ? "book" : "bank";
  }

  return ok({
    balanced: disagreeingPairs.length === 0,
    adjustedBankCents: bank,
    bookCents: book,
    clientTotalCents: clients,
    differences: {
      bankVsBook,
      bankVsClients,
      bookVsClients,
    },
    disagreeingPairs,
    oddOneOut,
    negativeClientIds: input.clientLedgers.filter((l) => l.balanceCents < 0).map((l) => l.clientId),
  });
}
