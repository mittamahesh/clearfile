import type { ToleranceBucket } from "@clearfile/rules";
import { type FeeLineView, type FeesView, money } from "@clearfile/workflows";

export type ResultTone = "clear" | "review" | "waiting";

export type FeeRow = {
  id: string;
  label: string;
  estimated: string;
  final: string;
  change: string;
  /** True when the Closing Disclosure charges more than the Loan Estimate. */
  rose: boolean;
  limit: string;
  result: { tone: ResultTone; label: string };
  /** True for a row that is over its limit and not yet cured. It is drawn with a warm background. */
  flagged: boolean;
};

export type FeeGroup = { bucket: ToleranceBucket; title: string; rows: FeeRow[] };

export type FeesModel = {
  status: FeesView["status"];
  reason: string | null;
  groups: FeeGroup[];
  lineCount: number;
  overCount: number;
  /** What is still owed to the buyer, as dollars. Null when the fees are not known. */
  owed: string | null;
  owedCents: number;
  credited: string | null;
  creditsAppliedCents: number;
  note: string;
  canAddCredit: boolean;
};

const BUCKETS: Array<{ bucket: ToleranceBucket; title: string }> = [
  { bucket: "zero", title: "Zero tolerance: no increase allowed" },
  { bucket: "ten-percent", title: "Ten percent: may rise 10% together" },
  { bucket: "unlimited", title: "No limit" },
];

function signed(cents: number): string {
  if (cents === 0) return money(0);
  return cents > 0 ? `+${money(cents)}` : `-${money(-cents)}`;
}

function limitText(bucket: ToleranceBucket, fees: FeesView): string {
  if (bucket === "zero") return "No increase";
  if (bucket === "ten-percent") return `10% (up to ${fees.display.tenLimit})`;
  return "No cap";
}

/** Whether a line is over its limit before any credit. Ten percent lines share one limit. */
function isOver(line: FeeLineView, fees: FeesView): boolean {
  if (line.bucket === "zero") return line.finalCents > line.estimatedCents;
  return line.bucket === "ten-percent" && fees.tenPercent.overLimit;
}

function overBy(line: FeeLineView, fees: FeesView): number {
  return line.bucket === "zero" ? line.finalCents - line.estimatedCents : fees.tenPercent.overCents;
}

function rowFor(line: FeeLineView, fees: FeesView, cured: boolean): FeeRow {
  const over = isOver(line, fees);
  const result: FeeRow["result"] = !over
    ? { tone: "clear", label: "Within limit" }
    : cured
      ? { tone: "clear", label: "Cured by credit" }
      : { tone: "review", label: `Over by ${money(overBy(line, fees))}` };
  return {
    id: line.id,
    label: line.label,
    estimated: line.display.estimated,
    final: line.display.final,
    change: signed(line.finalCents - line.estimatedCents),
    rose: line.finalCents > line.estimatedCents,
    limit: limitText(line.bucket, fees),
    result,
    flagged: over && !cured,
  };
}

function noteFor(fees: FeesView): string {
  if (fees.cureOutstandingCents > 0) {
    return `A ${fees.display.cureOutstanding} credit to the buyer cures the overage. A credit lowers charges, so the three-day clock does not restart.`;
  }
  if (fees.creditsAppliedCents > 0) {
    return `A ${fees.display.credits} credit has been added for the buyer. It lowered a charge, so the three-day clock did not restart.`;
  }
  return "Every fee is within its limit. Nothing needs a credit.";
}

export function buildFeesModel(fees: FeesView): FeesModel {
  if (fees.status !== "ready") {
    return {
      status: fees.status,
      reason: fees.reason,
      groups: [],
      lineCount: 0,
      overCount: 0,
      owed: null,
      owedCents: 0,
      credited: null,
      creditsAppliedCents: 0,
      note: "",
      canAddCredit: false,
    };
  }
  const cured = fees.cureOutstandingCents === 0 && fees.creditsAppliedCents > 0;
  const groups = BUCKETS.map(({ bucket, title }) => ({
    bucket,
    title,
    rows: fees.lines.filter((l) => l.bucket === bucket).map((l) => rowFor(l, fees, cured)),
  })).filter((group) => group.rows.length > 0);
  return {
    status: fees.status,
    reason: null,
    groups,
    lineCount: fees.lines.length,
    overCount: groups.reduce((n, g) => n + g.rows.filter((r) => r.flagged).length, 0),
    owed: fees.display.cureOutstanding,
    owedCents: fees.cureOutstandingCents,
    credited: fees.display.credits,
    creditsAppliedCents: fees.creditsAppliedCents,
    note: noteFor(fees),
    canAddCredit: fees.cureOutstandingCents > 0,
  };
}
