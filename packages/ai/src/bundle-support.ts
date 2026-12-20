import type { DocumentInput, DocumentPage } from "./types";

// A made-up 13-page PDF that holds several documents, shaped like the mixed bundle a person might drop:
// two insurance certificates, a homeowner directory form, a welcome letter, a blank page, and a
// certificate twice. Every name is invented. For tests only.

const ACORD = (n: number, page: number): string[] => [
  "ACORD CERTIFICATE OF LIABILITY INSURANCE (made up for tests)",
  `Certificate number: EX-CERT-000${n}`,
  "Producer: Example Insurance Agency, 555-010-0100",
  "Insured: Sample Ridge Homeowners Association",
  "Policy GL-0001 Effective 01/01/2026 Expires 01/01/2027",
  `Page ${page}`,
];

export const DIRECTORY_FORM = [
  "Homeowner Directory Information Form (made up for tests)",
  "Owner name: ______________________",
  "Phone: 555-010-0111",
  "Please return this form to the management office.",
];

export const WELCOME_LETTER = [
  "Welcome to Sample Ridge! (made up for tests)",
  "Dear new neighbour,",
  "We are glad you have joined our community.",
  "Trash is collected on Tuesdays.",
];

export const CERTIFICATE = [
  "Subdivision Information, including Resale Certificate (made up for tests)",
  "Regular assessment: $250.00 per quarter",
  "Total due and unpaid: $0.00",
  "TREC NO. 37-5",
];

/**
 * The pages of the 13-page bundle, in order, as lines of text: ACORD certificates (pages 1 to 3), the
 * directory form (4), the welcome letter (5 and 6), a blank page (7), the certificate (8 to 10) and
 * the same certificate again, page for page (11 to 13).
 */
export function mixedBundlePages(): string[][] {
  const certificate = [1, 2, 3].map((n) => [...CERTIFICATE, `Certificate page ${n}`]);
  return [
    ACORD(1, 1),
    ACORD(1, 2),
    ACORD(2, 1),
    DIRECTORY_FORM,
    WELCOME_LETTER,
    [...WELCOME_LETTER, "Garbage is collected on Fridays."],
    [],
    ...certificate,
    ...certificate.map((lines) => [...lines]),
  ];
}

export const documentOf = (pages: readonly (readonly string[])[], kind = "hoa-statement") =>
  ({
    id: "bundle",
    kind,
    pages: pages.map((lines, index): DocumentPage => ({ page: index + 1, lines: [...lines] })),
  }) as DocumentInput;
