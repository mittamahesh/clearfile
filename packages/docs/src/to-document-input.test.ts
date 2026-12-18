import type { DocumentInput as ReaderDocumentInput } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { type DocumentInput, type PdfPages, toDocumentInput } from "./index";

// Compile-time check: our local shape must stay assignable to the reader's own type.
const _assignable = (value: DocumentInput): ReaderDocumentInput => value;
void _assignable;

const pages: PdfPages = {
  pageCount: 2,
  pages: [
    { page: 1, lines: ["Line one", "Line two"], hasTextLayer: true, characterCount: 14 },
    { page: 2, lines: [], hasTextLayer: false, characterCount: 0 },
  ],
  needsOcr: true,
  warnings: ["Page 2 has little or no text."],
};

describe("toDocumentInput", () => {
  it("keeps page numbers and lines and adds the id and kind", () => {
    const input = toDocumentInput(pages, { id: "doc-1", kind: "hoa-statement" });
    expect(input).toEqual({
      id: "doc-1",
      kind: "hoa-statement",
      pages: [
        { page: 1, lines: ["Line one", "Line two"] },
        { page: 2, lines: [] },
      ],
    });
  });

  it("copies the lines so later changes to the source do not leak in", () => {
    const input = toDocumentInput(pages, { id: "doc-2", kind: "tax-bill" });
    expect(input.pages[0]?.lines).not.toBe(pages.pages[0]?.lines);
  });
});
