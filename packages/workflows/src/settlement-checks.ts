import { isUnknownClosing, type TitleFile } from "@clearfile/core";
import {
  earliestClosingDate,
  evaluateTolerance,
  type FeeLine,
  reconcileTrustAccount,
} from "@clearfile/rules";
import { acceptedCents } from "./document-checks";
import { money, shortDate } from "./format";
import type { ClockView, FeeLineView, FeesView, TrustView } from "./settlement-types";
import type { DocumentReading, FileFacts, WorkflowContext } from "./state";

const lineView = (l: FeeLine): FeeLineView => ({
  id: l.id,
  label: l.label,
  bucket: l.bucket,
  estimatedCents: l.estimatedCents,
  finalCents: l.finalCents,
  display: { estimated: money(l.estimatedCents), final: money(l.finalCents) },
});

function emptyFees(reason: string): FeesView {
  const none = money(null);
  return {
    status: "unknown",
    reason,
    lines: [],
    tenPercent: { estimatedCents: 0, finalCents: 0, limitCents: 0, overCents: 0, overLimit: false },
    zeroIncreaseCents: 0,
    cureCents: 0,
    creditsAppliedCents: 0,
    cureOutstandingCents: 0,
    display: {
      tenEstimated: none,
      tenFinal: none,
      tenLimit: none,
      tenOver: none,
      cure: none,
      credits: none,
      cureOutstanding: none,
    },
  };
}

/** Fee lines against the 10% and zero tolerance limits, using the rules package. */
export function feesSection(
  facts: FileFacts | undefined,
  fees: DocumentReading | undefined,
): FeesView {
  const estimate = fees ? acceptedCents(fees, "fee_estimate") : null;
  const final = fees ? acceptedCents(fees, "fee_final") : null;
  if (estimate === null || final === null || facts === undefined) {
    return emptyFees("The recording fee schedule has not been read, or a figure needs a person.");
  }
  const lines: FeeLine[] = [
    ...facts.feeLines,
    {
      id: "recording",
      label: "Recording fees",
      bucket: "ten-percent",
      estimatedCents: estimate,
      finalCents: final,
    },
  ];
  const report = evaluateTolerance(lines);
  if (!report.ok) return emptyFees(`The fees could not be checked (${report.reason}).`);
  const r = report.value;
  const credits = facts.credits.reduce((sum, c) => sum + c.cents, 0);
  const outstanding = Math.max(0, r.totalCureCents - credits);
  const over = Math.max(0, r.tenPercent.finalCents - r.tenPercent.limitCents);
  return {
    status: "ready",
    reason: null,
    lines: lines.map(lineView),
    tenPercent: {
      estimatedCents: r.tenPercent.estimatedCents,
      finalCents: r.tenPercent.finalCents,
      limitCents: r.tenPercent.limitCents,
      overCents: over,
      overLimit: r.tenPercent.overLimit,
    },
    zeroIncreaseCents: r.zero.cureCents,
    cureCents: r.totalCureCents,
    creditsAppliedCents: credits,
    cureOutstandingCents: outstanding,
    display: {
      tenEstimated: money(r.tenPercent.estimatedCents),
      tenFinal: money(r.tenPercent.finalCents),
      tenLimit: money(r.tenPercent.limitCents),
      tenOver: money(over),
      cure: money(r.totalCureCents),
      credits: money(credits),
      cureOutstanding: money(outstanding),
    },
  };
}

/** The three-business-day wait after the borrower receives the Closing Disclosure. */
export function clockSection(file: TitleFile, facts: FileFacts | undefined): ClockView {
  const base = { closingDate: file.closingDate, restartedByCredit: false } as const;
  const received = facts?.cdReceivedOn ?? null;
  if (isUnknownClosing(file.closingDate)) {
    return {
      ...base,
      status: "unknown",
      cdReceivedOn: received,
      earliestClosingDate: null,
      reason: "The closing date is not set yet, so the clock cannot be checked.",
    };
  }
  if (received === null) {
    return {
      ...base,
      status: "unknown",
      cdReceivedOn: null,
      earliestClosingDate: null,
      reason: "The Closing Disclosure has not been delivered, so the clock has not started.",
    };
  }
  const earliest = earliestClosingDate(received);
  if (!earliest.ok) {
    return {
      ...base,
      status: "unknown",
      cdReceivedOn: received,
      earliestClosingDate: null,
      reason: `The clock could not be worked out (${earliest.reason}).`,
    };
  }
  const met = file.closingDate >= earliest.value;
  return {
    ...base,
    status: met ? "ready" : "blocked",
    cdReceivedOn: received,
    earliestClosingDate: earliest.value,
    reason: met
      ? `Closing Disclosure received ${shortDate(received)}; closing on ${shortDate(file.closingDate)} is on or after ${shortDate(earliest.value)}.`
      : `Closing on ${shortDate(file.closingDate)} is before the earliest date, ${shortDate(earliest.value)}.`,
  };
}

/** Bank, books and client ledgers must be the same number. Never plugged. */
export function trustSection(ctx: WorkflowContext, fileId: string): TrustView {
  const t = ctx.ledger.trust;
  const result = reconcileTrustAccount({
    bankBalanceCents: t.bankBalanceCents,
    bookBalanceCents: t.bookBalanceCents,
    clientLedgers: Object.entries(t.clientBalancesCents).map(([clientId, balanceCents]) => ({
      clientId,
      balanceCents,
    })),
    outstandingItems: t.outstandingItems,
  });
  const fileLedger = t.clientBalancesCents[fileId] ?? 0;
  if (!result.ok) {
    return {
      status: "blocked",
      balanced: false,
      adjustedBankCents: 0,
      bookCents: 0,
      clientTotalCents: 0,
      fileLedgerCents: fileLedger,
      reason: `The trust account could not be reconciled (${result.reason}).`,
      display: { bank: "unknown", book: "unknown", clients: "unknown", file: money(fileLedger) },
    };
  }
  const r = result.value;
  const clean = r.balanced && r.negativeClientIds.length === 0;
  return {
    status: clean ? "ready" : "blocked",
    balanced: r.balanced,
    adjustedBankCents: r.adjustedBankCents,
    bookCents: r.bookCents,
    clientTotalCents: r.clientTotalCents,
    fileLedgerCents: fileLedger,
    reason: clean
      ? "Bank, books and client ledgers agree."
      : "The trust account does not balance or a client ledger is negative.",
    display: {
      bank: money(r.adjustedBankCents),
      book: money(r.bookCents),
      clients: money(r.clientTotalCents),
      file: money(fileLedger),
    },
  };
}
