import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_PAGES,
  PdfLimitError,
  PdfReadError,
  pdfToPages,
} from "./index";

type Draw = { text: string; x: number; y: number; size?: number };

// Synthetic PDFs only. Every word and number below is made up.
async function makePdf(pages: Draw[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const draws of pages) {
    const page = doc.addPage([612, 792]);
    if (draws.length === 0) page.drawRectangle({ x: 50, y: 600, width: 200, height: 80 });
    for (const d of draws) {
      page.drawText(d.text, { x: d.x, y: d.y, size: d.size ?? 12, font });
    }
  }
  return doc.save();
}

const ROW: Draw[] = [
  { text: "Sample item fee", x: 50, y: 700 },
  { text: "$225.00", x: 450, y: 700 },
];

describe("pdfToPages", () => {
  it("keeps a label and its amount on one line with a wide gap", async () => {
    const result = await pdfToPages(await makePdf([ROW]));
    expect(result.pages[0]?.lines).toEqual(["Sample item fee   $225.00"]);
  });

  it("returns lines top to bottom and drops empty lines", async () => {
    const bytes = await makePdf([
      [
        { text: "Third", x: 50, y: 500 },
        { text: "First line of a synthetic letter, long enough", x: 50, y: 700 },
        { text: "   ", x: 50, y: 650 },
        { text: "Second", x: 50, y: 600 },
      ],
    ]);
    const result = await pdfToPages(bytes);
    expect(result.pages[0]?.lines).toEqual([
      "First line of a synthetic letter, long enough",
      "Second",
      "Third",
    ]);
  });

  it("reads several pages in order with their counts", async () => {
    const bytes = await makePdf([
      [{ text: "Alpha page one has enough text to count", x: 50, y: 700 }],
      [{ text: "Beta page two has enough text to count", x: 50, y: 700 }],
      [{ text: "Gamma page three has enough text to count", x: 50, y: 700 }],
    ]);
    const result = await pdfToPages(bytes);
    expect(result.pageCount).toBe(3);
    expect(result.pages.map((p) => p.page)).toEqual([1, 2, 3]);
    expect(result.pages[1]?.lines).toEqual(["Beta page two has enough text to count"]);
    expect(result.pages.every((p) => p.hasTextLayer)).toBe(true);
    expect(result.pages[0]?.characterCount).toBe("Alphapageonehasenoughtexttocount".length);
    expect(result.needsOcr).toBe(false);
    expect(result.warnings).toEqual([]);
  });

  it("flags a page with no text layer as needing OCR", async () => {
    const bytes = await makePdf([
      [{ text: "A page with a real text layer, plenty of it", x: 50, y: 700 }],
      [],
    ]);
    const result = await pdfToPages(bytes);
    expect(result.pages[1]).toEqual({ page: 2, lines: [], hasTextLayer: false, characterCount: 0 });
    expect(result.needsOcr).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("Page 2");
  });

  it("treats a page with only a few characters as needing OCR, and the threshold is adjustable", async () => {
    const bytes = await makePdf([[{ text: "Tiny", x: 50, y: 700 }]]);
    const strict = await pdfToPages(bytes);
    expect(strict.pages[0]?.hasTextLayer).toBe(true);
    expect(strict.needsOcr).toBe(true);
    const relaxed = await pdfToPages(bytes, { minCharactersPerPage: 4 });
    expect(relaxed.needsOcr).toBe(false);
  });

  it("does not change the caller's bytes", async () => {
    const bytes = await makePdf([ROW]);
    const copy = bytes.slice();
    await pdfToPages(bytes);
    expect(bytes).toEqual(copy);
  });

  it("refuses an empty buffer", async () => {
    await expect(pdfToPages(new Uint8Array(0))).rejects.toMatchObject({
      name: "PdfReadError",
      code: "empty",
    });
  });

  it("refuses garbage bytes with a plain message", async () => {
    const error = await pdfToPages(new TextEncoder().encode("this is not a pdf")).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error).toMatchObject({ code: "corrupt" });
    expect((error as PdfReadError).message).toMatch(/not a valid PDF/);
  });

  it("refuses a file with more pages than the limit", async () => {
    const bytes = await makePdf([ROW, ROW, ROW]);
    const error = await pdfToPages(bytes, { maxPages: 2 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfLimitError);
    expect(error).toMatchObject({ limit: "pages" });
    expect((error as PdfLimitError).message).toContain("3 pages");
  });

  it("uses a default page limit of 60", async () => {
    expect(DEFAULT_MAX_PAGES).toBe(60);
    const bytes = await makePdf(Array.from({ length: 61 }, () => ROW));
    await expect(pdfToPages(bytes)).rejects.toMatchObject({
      name: "PdfLimitError",
      limit: "pages",
    });
    const ok = await makePdf(Array.from({ length: 60 }, () => ROW));
    expect((await pdfToPages(ok)).pageCount).toBe(60);
  });

  it("refuses a file over the byte limit before reading it", async () => {
    expect(DEFAULT_MAX_BYTES).toBe(25 * 1024 * 1024);
    const bytes = await makePdf([ROW]);
    const error = await pdfToPages(bytes, { maxBytes: bytes.byteLength - 1 }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PdfLimitError);
    expect(error).toMatchObject({ limit: "bytes" });
    expect((await pdfToPages(bytes, { maxBytes: bytes.byteLength })).pageCount).toBe(1);
  });
});
