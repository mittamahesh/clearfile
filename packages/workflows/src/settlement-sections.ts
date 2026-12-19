import { isUnknownClosing, type TitleFile } from "@clearfile/core";
import { payoffTotal, prorateAnnualPropertyTax, prorateHoaDues } from "@clearfile/rules";
import { acceptedCents, acceptedValue } from "./document-checks";
import { money } from "./format";
import type { PayoffView, ProrationView } from "./settlement-types";
import type { DocumentReading, FileFacts } from "./state";

/** Why a figure that counts days to closing stays unknown until a person sets the date. */
const NO_CLOSING_DATE = "The closing date is not set yet, so this cannot be worked out.";

const NO_PAYOFF_DISPLAY = {
  quoted: "unknown",
  perDiem: "unknown",
  extraInterest: "unknown",
  total: "unknown",
  estimate: "unknown",
  variance: "unknown",
};

function payoffUnknown(reason: string, status: PayoffView["status"] = "unknown"): PayoffView {
  return {
    status,
    reason,
    quotedCents: null,
    perDiemCents: null,
    goodThrough: null,
    extraDays: 0,
    extraInterestCents: null,
    totalCents: null,
    stale: false,
    estimateCents: null,
    varianceCents: null,
    evidence: null,
    display: NO_PAYOFF_DISPLAY,
  };
}

/** Payoff to wire: the lender's figure plus one per diem for each day closing is past good-through. */
export function payoffSection(
  file: TitleFile,
  facts: FileFacts | undefined,
  reading: DocumentReading | undefined,
): PayoffView {
  if (!file.parties.some((p) => p.role === "payoffLender")) {
    return payoffUnknown("There is no loan to pay off on this file.", "not-applicable");
  }
  if (isUnknownClosing(file.closingDate)) return payoffUnknown(NO_CLOSING_DATE);
  const quoted = reading ? acceptedCents(reading, "payoff_amount") : null;
  const perDiem = reading ? acceptedCents(reading, "per_diem") : null;
  const goodThrough = reading ? acceptedValue(reading, "good_through_date") : null;
  if (!reading || quoted === null || perDiem === null || goodThrough === null) {
    return payoffUnknown("The payoff letter has not been read, or a figure needs a person.");
  }
  // The letter gives one all-in figure, so it goes in as the quoted amount with nothing added.
  const total = payoffTotal({
    principalCents: quoted,
    accruedInterestCents: 0,
    feesCents: 0,
    perDiemCents: perDiem,
    goodThrough,
    closingDate: file.closingDate,
  });
  if (!total.ok) return payoffUnknown(`The payoff could not be worked out (${total.reason}).`);
  const estimate = facts?.payoffEstimateCents ?? null;
  const variance = estimate === null ? null : quoted - estimate;
  const read = reading.fields.payoff_amount?.value;
  return {
    status: "ready",
    reason: null,
    quotedCents: quoted,
    perDiemCents: perDiem,
    goodThrough,
    extraDays: total.value.extraDays,
    extraInterestCents: total.value.extraInterestCents,
    totalCents: total.value.totalCents,
    stale: total.value.stale,
    estimateCents: estimate,
    varianceCents: variance,
    evidence: read ? { quote: read.quote, page: read.page } : null,
    display: {
      quoted: money(quoted),
      perDiem: money(perDiem),
      extraInterest: money(total.value.extraInterestCents),
      total: money(total.value.totalCents),
      estimate: money(estimate),
      variance: money(variance),
    },
  };
}

function prorationUnknown(reason: string): ProrationView {
  return {
    status: "unknown",
    reason,
    totalCents: null,
    sellerShareCents: null,
    buyerShareCents: null,
    sellerDays: null,
    buyerDays: null,
    display: { total: "unknown", seller: "unknown", buyer: "unknown" },
  };
}

function prorationView(
  totalCents: number,
  p: { sellerShareCents: number; buyerShareCents: number; sellerDays: number; buyerDays: number },
): ProrationView {
  return {
    status: "ready",
    reason: null,
    totalCents,
    sellerShareCents: p.sellerShareCents,
    buyerShareCents: p.buyerShareCents,
    sellerDays: p.sellerDays,
    buyerDays: p.buyerDays,
    display: {
      total: money(totalCents),
      seller: money(p.sellerShareCents),
      buyer: money(p.buyerShareCents),
    },
  };
}

/** The annual tax bill split by calendar days between seller and buyer. */
export function taxSection(
  file: TitleFile,
  facts: FileFacts | undefined,
  reading: DocumentReading | undefined,
): ProrationView {
  if (isUnknownClosing(file.closingDate)) return prorationUnknown(NO_CLOSING_DATE);
  const annual = reading ? acceptedCents(reading, "tax_amount") : null;
  if (annual === null || facts === undefined)
    return prorationUnknown("The tax bill has not been read.");
  const split = prorateAnnualPropertyTax({
    annualTaxCents: annual,
    taxYear: facts.taxYear,
    closingDate: file.closingDate,
    closingDayOwner: facts.closingDayOwner,
    basis: "actual/365",
  });
  return split.ok
    ? prorationView(annual, split.value)
    : prorationUnknown(`The tax split failed (${split.reason}).`);
}

/** One month of HOA dues split by calendar days. */
export function hoaSection(
  file: TitleFile,
  facts: FileFacts | undefined,
  reading: DocumentReading | undefined,
): ProrationView {
  if (isUnknownClosing(file.closingDate)) return prorationUnknown(NO_CLOSING_DATE);
  const dues = reading ? acceptedCents(reading, "monthly_dues") : null;
  if (dues === null || facts === undefined)
    return prorationUnknown("The HOA statement has not been read.");
  const month = file.closingDate.slice(0, 7);
  const lastDay = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  const split = prorateHoaDues({
    duesCents: dues,
    periodStart: `${month}-01`,
    periodEnd: `${month}-${String(lastDay).padStart(2, "0")}`,
    closingDate: file.closingDate,
    closingDayOwner: facts.closingDayOwner,
  });
  return split.ok
    ? prorationView(dues, split.value)
    : prorationUnknown(`The HOA split failed (${split.reason}).`);
}
