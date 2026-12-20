import { PDFDocument, StandardFonts } from "pdf-lib";

const PAGE = { width: 612, height: 792 } as const;
const FONT_SIZE = 10;
const LINE_HEIGHT = 14;
const LEFT = 50;
const TOP = 740;

/**
 * A real PDF with a text layer: each string is one printed line on its page. It is made the same way
 * every time (no clock, no producer stamp), so the same lines always give the same bytes. The lines
 * are plain ASCII, which the built-in Helvetica font can print.
 */
export async function textPdf(pages: readonly (readonly string[])[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    for (const [index, text] of lines.entries()) {
      page.drawText(text, { x: LEFT, y: TOP - index * LINE_HEIGHT, size: FONT_SIZE, font });
    }
  }
  return doc.save({ useObjectStreams: false });
}
