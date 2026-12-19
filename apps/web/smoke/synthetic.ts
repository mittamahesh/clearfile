import { PDFDocument, StandardFonts } from "pdf-lib";
import { containsText, isoDate, moneyCents } from "./checks.ts";

// Everything the smoke test types, pastes or uploads is made up here, and says "SMOKE TEST" so the
// owner can tell it from real work. No real person, address, amount or document.

export const MARK = "SMOKE TEST";

export type Variant = "pasted" | "pdf";

type Deal = {
  street: string;
  line: string;
  buyer: string;
  seller: string;
  price: string;
  earnest: string;
  contractDate: string;
  closingDate: string;
};

const DEALS: Record<Variant, Deal> = {
  pasted: {
    street: "4821 Smoke Test Lane",
    line: "4821 Smoke Test Lane, Exampleton, TX 78999",
    buyer: "SMOKE TEST Buyer One",
    seller: "SMOKE TEST Seller Two",
    price: "$412,500.00",
    earnest: "$5,000.00",
    contractDate: "March 3, 2027",
    closingDate: "April 16, 2027",
  },
  pdf: {
    street: "4822 Smoke Test Lane",
    line: "4822 Smoke Test Lane, Exampleton, TX 78999",
    buyer: "SMOKE TEST Buyer Three",
    seller: "SMOKE TEST Seller Four",
    price: "$418,000.00",
    earnest: "$6,000.00",
    contractDate: "March 5, 2027",
    closingDate: "April 20, 2027",
  },
};

export function contractLines(variant: Variant): string[] {
  const deal = DEALS[variant];
  return [
    `${MARK} - RESIDENTIAL PURCHASE CONTRACT (made up, not a real document)`,
    `Property address: ${deal.line}`,
    `Buyer: ${deal.buyer}`,
    `Seller: ${deal.seller}`,
    `Purchase price: ${deal.price}`,
    `Earnest money: ${deal.earnest}`,
    `Contract date: ${deal.contractDate}`,
    `Closing date: ${deal.closingDate}`,
  ];
}

export const contractText = (variant: Variant): string => contractLines(variant).join("\n");

/** A one-page PDF with a real text layer, made on the fly. */
export async function contractPdf(variant: Variant): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  for (const [i, text] of contractLines(variant).entries()) {
    page.drawText(text, { x: 50, y: 700 - i * 24, size: 12, font });
  }
  return Buffer.from(await doc.save());
}

export type Expected = {
  label: string;
  shows: string;
  matches: (display: string) => boolean;
};

/** What the review screen should show for each value, compared after tidying (see checks.ts). */
export function expectedFields(variant: Variant): Expected[] {
  const deal = DEALS[variant];
  const money = (label: string, value: string): Expected => ({
    label,
    shows: value,
    matches: (display) => moneyCents(display) === moneyCents(value),
  });
  const date = (label: string, value: string): Expected => ({
    label,
    shows: value,
    matches: (display) => isoDate(display) === isoDate(value),
  });
  return [
    {
      label: "Property address",
      shows: deal.line,
      matches: (display) => containsText(display, deal.street),
    },
    {
      label: "Buyer name",
      shows: deal.buyer,
      matches: (display) => containsText(display, deal.buyer),
    },
    {
      label: "Seller name",
      shows: deal.seller,
      matches: (display) => containsText(display, deal.seller),
    },
    money("Purchase price", deal.price),
    money("Earnest money", deal.earnest),
    date("Contract date", deal.contractDate),
    date("Closing date", deal.closingDate),
  ];
}
