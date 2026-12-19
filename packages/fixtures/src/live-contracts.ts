import { purchaseContract } from "./builders";
import type { DocumentFixture } from "./types";

// Made-up contracts for the "New file" tests. None of these people, streets or amounts is real, and
// none of them is the Birch Ln sample the demo reads. They are not part of the demo's documents.

/** Two buyers on one line, a clean closing date. */
export const CONTRACT_WILLOW = purchaseContract({
  id: "live-contract-willow",
  fileId: null,
  property: "27 Willow Court, Round Rock, TX 78664",
  buyer: "Priya Natarajan and Tomas Whitfield",
  seller: "Marguerite Oyelaran",
  price: "389500.00",
  earnest: "5000.00",
  contractDate: "2026-12-08",
  closingLine: "January 29, 2027.",
});

/** A different deal, so a second file can be told apart from the first. */
export const CONTRACT_HAWTHORN = purchaseContract({
  id: "live-contract-hawthorn",
  fileId: null,
  property: "914 Hawthorn Lane, Georgetown, TX 78626",
  buyer: "Daniela Kowalczyk",
  seller: "Everett and Ruth Lindahl",
  price: "512000.00",
  earnest: "10000.00",
  contractDate: "2026-12-14",
  closingLine: "February 19, 2027.",
});

const alder = purchaseContract({
  id: "live-contract-alder",
  fileId: null,
  property: "5 Alder Row, Cedar Park, TX 78613",
  buyer: "Imani Okonkwo-Reyes",
  seller: "Dmitri Valcourt",
  price: "275000.00",
  earnest: "3000.00",
  contractDate: "2026-12-10",
  closingLine: "",
});

/** The purchase price has a smudged digit, and no closing date is printed (it is in an addendum). */
export const CONTRACT_ALDER_SMUDGED: DocumentFixture = {
  ...alder,
  pages: [
    {
      page: 1,
      lines:
        alder.pages[0]?.lines.map((line) =>
          line.startsWith("Purchase price:") ? "Purchase price: $2?5,000.00" : line,
        ) ?? [],
    },
    { page: 2, lines: ["The closing date is set in the attached addendum."] },
  ],
};

/** The same text a person would paste: lines in order, a form feed between pages. */
export function asPastedText(doc: DocumentFixture): string {
  return doc.pages.map((page) => page.lines.join("\n")).join("\f");
}

export const LIVE_CONTRACTS: DocumentFixture[] = [
  CONTRACT_WILLOW,
  CONTRACT_HAWTHORN,
  CONTRACT_ALDER_SMUDGED,
];
