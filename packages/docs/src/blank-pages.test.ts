import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { blankPages, PdfReadError } from "./index";

// Synthetic pages only: one with nothing on it, one with text, one with a drawn box.
async function pdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([612, 792]);
  doc.addPage([612, 792]).drawText("Made-up text on this page, large enough to see", {
    x: 40,
    y: 400,
    size: 40,
    font,
  });
  doc.addPage([612, 792]).drawRectangle({ x: 100, y: 100, width: 300, height: 300 });
  doc.addPage([612, 792]);
  return doc.save();
}

describe("blankPages", () => {
  it("names the pages with nothing on them and no others", async () => {
    expect(await blankPages(await pdf(), [1, 2, 3, 4])).toEqual([1, 4]);
  });

  it("says nothing about pages it was not asked about", async () => {
    expect(await blankPages(await pdf(), [2, 3])).toEqual([]);
    expect(await blankPages(await pdf(), [])).toEqual([]);
  });

  it("refuses a page that is not in the file", async () => {
    await expect(blankPages(await pdf(), [9])).rejects.toBeInstanceOf(PdfReadError);
  });
});
