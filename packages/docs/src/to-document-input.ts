import type { PdfPages } from "./pdf-to-pages";

// A local copy of the reader's document shape, so this package depends on nothing else in the repo.
// A test checks it stays assignable to the reader's own type in packages/ai.
export type DocumentKind =
  | "payoff-letter"
  | "commitment"
  | "wire-instructions"
  | "hoa-statement"
  | "tax-bill"
  | "recording-fees"
  | "purchase-contract"
  | "lien-search-report"
  | "municipal-search-response"
  | "assessor-record";

export type DocumentInput = {
  id: string;
  kind: DocumentKind;
  pages: readonly { page: number; lines: readonly string[]; source?: "text" | "scan" }[];
};

/** Wraps extracted pages in the shape the reader expects. It does not check needsOcr: the caller does. */
export function toDocumentInput(
  pages: PdfPages,
  meta: { id: string; kind: DocumentKind },
): DocumentInput {
  return {
    id: meta.id,
    kind: meta.kind,
    pages: pages.pages.map((page) => ({ page: page.page, lines: [...page.lines] })),
  };
}
