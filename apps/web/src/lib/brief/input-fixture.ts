import type { BriefInput, FieldRead, Reading } from "./types";

/** A field that was read and accepted. Made-up values only. */
export const field = (value: string, page = 1, quote = `Line: ${value}`): FieldRead => ({
  status: "accepted",
  value,
  quote,
  page,
});

export const reading = (documentId: string, fields: Record<string, FieldRead>): Reading => ({
  documentId,
  fields,
});

/**
 * A made-up file where every row of the brief is clear. Tests change one part at a time, so each
 * row is shown to be the only reason the file is or is not ready.
 */
export function clearInput(over: Partial<BriefInput> = {}): BriefInput {
  return {
    fileId: "file-1",
    slug: "1-test-st",
    today: "2026-12-17",
    closingDate: "2026-12-26",
    stage: "requirements",
    started: true,
    live: false,
    readings: {
      "purchase-contract": reading("doc-contract", {
        contract_date: field("2026-12-05"),
        purchase_price: field("412000.00"),
      }),
      commitment: reading("doc-commitment", {
        commitment_number: field("CM-1"),
        effective_date: field("2026-12-11"),
      }),
      "lien-search-report": reading("doc-lien", {
        as_of_date: field("2026-12-13"),
        tax_status_current_year: field("paid"),
        prior_years_taxes_owed: field("no"),
        utility_status: field("paid"),
        permit_status: field("no-open-permits"),
        code_enforcement_status: field("none"),
        special_assessment_status: field("none"),
      }),
      "payoff-letter": reading("doc-payoff", {
        payoff_amount: field("198400.00", 1, "Total payoff amount: $198,400.00"),
      }),
    },
    requirements: [
      {
        code: "closing-attendees",
        label: "Closing attendees confirmed",
        open: false,
        received: false,
        dueAt: "2026-12-24",
        ownerRole: "closer",
        askedOn: null,
      },
    ],
    schedule: { documentId: "doc-commitment", requirements: [], exceptions: [] },
    payoff: {
      status: "ready",
      reason: null,
      quotedCents: 19_840_000,
      perDiemCents: 3606,
      goodThrough: "2026-12-28",
      extraDays: 0,
      extraInterestCents: 0,
      totalCents: 19_840_000,
      stale: false,
      estimateCents: 19_840_000,
      varianceCents: 0,
      evidence: null,
      display: {
        quoted: "",
        perDiem: "",
        extraInterest: "",
        total: "",
        estimate: "",
        variance: "",
      },
    },
    clock: {
      status: "ready",
      cdReceivedOn: "2026-12-10",
      earliestClosingDate: "2026-12-14",
      closingDate: "2026-12-26",
      restartedByCredit: false,
      reason: "Closing Disclosure received Dec 10; closing on Dec 26 is on or after Dec 14.",
    },
    varianceFlag: null,
    instructions: {
      hasRequested: true,
      hasVerified: true,
      changePending: false,
      requestedLastFour: "7316",
      verifiedLastFour: "7316",
      lenderPhone: "555-010-0188",
    },
    release: { canRelease: true, checks: [] },
    resale: {
      certificateSeen: true,
      totalDue: { cents: 25_000, quote: "Total due: $250.00", page: 2 },
      regular: { cents: 25_000, period: "quarterly", quote: "Regular: $250.00", page: 2 },
      special: { text: "None", quote: "Special assessment: None", page: 2 },
      transferFeeTotalCents: 37_500,
      transferFeeReason: null,
      flags: [],
    },
    drafts: [],
    ...over,
  };
}
