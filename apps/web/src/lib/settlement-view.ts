import type { OutstandingItem } from "@clearfile/rules";
import {
  money,
  type PayoffView,
  type ProrationView,
  type SettlementView,
  shortDate,
} from "@clearfile/workflows";
import { formatFullDate, formatTime } from "./format";
import { buildClockModel, type ClockModel, roomLabel } from "./settlement-clock";
import { buildFeesModel, type FeesModel } from "./settlement-fees";
import { wallTime } from "./workspace/basics";

export type Tone = "clear" | "review" | "held" | "waiting";

export type FileFacts = {
  id: string;
  slug: string;
  stageIndex: number;
  buyers: string[];
  sellers: string[];
  lender: string | null;
  /** The name of the person who signed off the settlement, when someone has. */
  signerName: string | null;
};

export type TrustInputs = { bankStatementCents: number; outstanding: readonly OutstandingItem[] };

export type PayoffModel = {
  status: PayoffView["status"];
  reason: string | null;
  total: string;
  quoted: string;
  perDiem: string;
  goodThrough: string;
  extraLine: string;
  estimate: string;
  variance: string | null;
  evidence: { quote: string; page: number } | null;
  /** Shown as a warning when the letter runs out before closing. */
  stale: string | null;
  /** Shown when the figure is far from the estimate. */
  varianceNote: string | null;
};

export type ProrationRow = {
  id: "tax" | "hoa";
  label: string;
  status: ProrationView["status"];
  reason: string | null;
  basis: string;
  seller: string;
  buyer: string;
  total: string;
};

export type TrustModel = {
  tone: Tone;
  chip: string;
  columns: Array<{ id: string; label: string; value: string; note: string }>;
  differences: Array<{ id: string; label: string; value: string; balanced: boolean }>;
  fileLedger: string;
  reason: string;
};

export type Blocker = { text: string; href: string; action: string };

export type SettlementModel = {
  fileId: string;
  slug: string;
  address: string;
  stageIndex: number;
  subtitle: string;
  closing: string;
  stats: Array<{ label: string; value: string; hint: string }>;
  payoff: PayoffModel | null;
  prorations: ProrationRow[];
  fees: FeesModel;
  clock: ClockModel;
  trust: TrustModel;
  blockers: Blocker[];
  canSignOff: boolean;
  /** Who signed the settlement off and when, in words. Null while it is still open. */
  signedOff: { by: string; when: string } | null;
};

const signedOffWhen = (at: string): string => `${formatFullDate(at)} at ${formatTime(at)}`;

function list(names: readonly string[]): string {
  return names.length > 0 ? names.join(" and ") : "unknown";
}

function payoffModel(view: PayoffView): PayoffModel | null {
  if (view.status === "not-applicable") return null;
  const unknown = view.status === "unknown";
  const d = view.display;
  const days = view.extraDays;
  return {
    status: view.status,
    reason: view.reason,
    total: d.total,
    quoted: d.quoted,
    perDiem: d.perDiem,
    goodThrough: view.goodThrough === null ? "unknown" : shortDate(view.goodThrough),
    extraLine: unknown
      ? "unknown"
      : days > 0
        ? `${days} extra ${days === 1 ? "day" : "days"} of interest, ${d.extraInterest}`
        : "None: the letter covers closing day",
    estimate: d.estimate,
    variance: view.varianceCents === null ? null : d.variance,
    evidence: view.evidence,
    stale:
      view.stale && view.goodThrough !== null
        ? `This payoff letter runs out on ${shortDate(view.goodThrough)}, before closing. We add ${days} ${days === 1 ? "day" : "days"} of interest (${d.extraInterest}) so the figure covers closing day. Ask the lender for a new letter if closing moves.`
        : null,
    varianceNote:
      view.varianceCents !== null && Math.abs(view.varianceCents) > 0
        ? `The letter is ${money(Math.abs(view.varianceCents))} ${view.varianceCents > 0 ? "above" : "below"} the ${d.estimate} estimate.`
        : null,
  };
}

function prorationRow(id: ProrationRow["id"], label: string, p: ProrationView): ProrationRow {
  const known = p.status === "ready";
  return {
    id,
    label,
    status: p.status,
    reason: p.reason,
    basis: known
      ? `${id === "tax" ? "Tax for the year" : "Dues for the month"} ${p.display.total}: seller owes ${p.sellerDays} days, buyer owes ${p.buyerDays} days`
      : (p.reason ?? "Not read yet"),
    seller: p.display.seller,
    buyer: p.display.buyer,
    total: p.display.total,
  };
}

const KIND: Record<OutstandingItem["kind"], string> = {
  "deposit-in-transit": "deposit in transit",
  "outstanding-check": "outstanding check",
};

function trustModel(view: SettlementView["trust"], inputs: TrustInputs): TrustModel {
  const adjusted = view.adjustedBankCents;
  const diff = (id: string, label: string, cents: number) => ({
    id,
    label,
    value: money(Math.abs(cents)),
    balanced: cents === 0,
  });
  const items = inputs.outstanding.map((o) => `${KIND[o.kind]} ${money(o.cents)}`);
  return {
    tone: view.status === "ready" ? "clear" : "held",
    chip: view.status === "ready" ? "Balanced" : "Does not balance",
    columns: [
      {
        id: "bank",
        label: "Bank",
        value: view.display.bank,
        note:
          items.length > 0
            ? `Statement ${money(inputs.bankStatementCents)} plus ${items.join(", ")}`
            : `Statement ${money(inputs.bankStatementCents)}`,
      },
      { id: "book", label: "Books", value: view.display.book, note: "The trust account journal" },
      {
        id: "clients",
        label: "Client ledgers",
        value: view.display.clients,
        note: `All files together. This file holds ${view.display.file}`,
      },
    ],
    differences: [
      diff("bank-book", "Bank and books differ by", adjusted - view.bookCents),
      diff(
        "book-clients",
        "Books and client ledgers differ by",
        view.bookCents - view.clientTotalCents,
      ),
    ],
    fileLedger: view.display.file,
    reason: view.reason,
  };
}

/** Where a person goes to fix a blocker, by what the blocker says. */
export function blockerTarget(text: string, slug: string): { href: string; action: string } {
  if (text.includes("credit")) return { href: "#fees", action: "Go to the fees" };
  if (text.startsWith("Three-day clock")) return { href: "#clock", action: "See the clock" };
  if (text.startsWith("Trust account")) return { href: "#trust", action: "See the trust account" };
  return { href: `/files/${slug}`, action: "Open the file" };
}

function stats(model: Pick<SettlementModel, "fees" | "clock" | "prorations">) {
  const { fees, clock, prorations } = model;
  const checked = prorations.filter((p) => p.status === "ready").length;
  const missing = prorations.filter((p) => p.status !== "ready").map((p) => p.label);
  return [
    {
      label: "Three-day clock",
      value: clock.chip,
      hint: roomLabel(clock.roomDays),
    },
    {
      label: "Fees over their limit",
      value: fees.status === "ready" ? `${fees.overCount} of ${fees.lineCount}` : "Unknown",
      hint:
        fees.status === "ready"
          ? fees.overCount > 0
            ? "Recording fees"
            : "All within limits"
          : "Fees not read yet",
    },
    {
      label: "Credit needed",
      value: fees.owed ?? "Unknown",
      hint:
        fees.status !== "ready"
          ? "Fees not read yet"
          : fees.canAddCredit
            ? "To the buyer"
            : fees.creditsAppliedCents > 0
              ? `${fees.credited} added`
              : "Nothing owed",
    },
    {
      label: "Prorations",
      value: `${checked} of ${prorations.length} checked`,
      hint: missing.length > 0 ? `${missing.join(" and ")} not read yet` : "Tax and HOA dues",
    },
  ];
}

export function buildSettlementModel(
  view: SettlementView,
  file: FileFacts,
  trust: TrustInputs,
): SettlementModel {
  const fees = buildFeesModel(view.fees);
  const clock = buildClockModel(view.clock);
  const prorations = [
    prorationRow("tax", "Property tax", view.propertyTax),
    prorationRow("hoa", "HOA dues", view.hoa),
  ];
  return {
    fileId: view.fileId,
    slug: file.slug,
    address: view.address,
    stageIndex: file.stageIndex,
    subtitle: `Buyer ${list(file.buyers)} · Seller ${list(file.sellers)}${file.lender ? ` · ${file.lender}` : ""} · Closes ${clock.closing}. Every number below is worked out by code, not by the AI.`,
    closing: clock.closing,
    stats: stats({ fees, clock, prorations }),
    payoff: payoffModel(view.payoff),
    prorations,
    fees,
    clock,
    trust: trustModel(view.trust, trust),
    blockers: view.signOffBlockers.map((text) => ({ text, ...blockerTarget(text, file.slug) })),
    canSignOff: view.canSignOff,
    signedOff:
      view.signedOff === null
        ? null
        : {
            by: file.signerName ?? "Someone",
            // Saved as a real instant: read it on the viewer's clock, not as UTC.
            when: signedOffWhen(wallTime(view.signedOff.at)),
          },
  };
}
