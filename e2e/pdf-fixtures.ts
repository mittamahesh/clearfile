import { PDFDocument, StandardFonts } from "pdf-lib";

/** A made-up contract, one line per entry, for tests that read a contract. */
export type ContractLines = {
  address: string;
  buyer: string;
  seller: string;
  price: string;
  earnest?: string;
  contractDate?: string;
  closing?: string;
};

/** The printed lines of a made-up contract, in the label: value layout the fake gateway reads. */
export function contractLines(c: ContractLines, extra: string[] = []): string[] {
  return [
    "Residential Purchase Contract (made up for tests)",
    `Property address: ${c.address}`,
    `Buyer: ${c.buyer}`,
    `Seller: ${c.seller}`,
    `Purchase price: ${c.price}`,
    ...(c.earnest ? [`Earnest money: ${c.earnest}`] : []),
    ...(c.contractDate ? [`Contract date: ${c.contractDate}`] : []),
    ...(c.closing ? [`Closing date: ${c.closing}`] : []),
    ...extra,
  ];
}

/** A PDF with a text layer: each inner array is one page, each entry one printed line. */
export async function textPdf(pages: string[][]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([612, 792]);
    for (const [i, text] of lines.entries()) {
      page.drawText(text, { x: 50, y: 720 - i * 22, size: 11, font });
    }
  }
  return Buffer.from(await doc.save());
}

/** A PDF whose only page has a box and no text, like a scan. */
export async function scanLikePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawRectangle({ x: 50, y: 600, width: 200, height: 80 });
  return Buffer.from(await doc.save());
}
