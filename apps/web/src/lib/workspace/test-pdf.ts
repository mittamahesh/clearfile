import type { ModelRequest, ModelResponse, ModelTransport } from "@clearfile/ai";
import { createDemoRuntime, type DemoRuntime } from "@clearfile/workflows";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Helpers for the upload tests. Everything here is made up: no real document is ever used.

/** The printed lines of the synthetic tax bill, one page. */
export const TAX_BILL_LINES = [
  "Synthetic county tax bill, made up for tests",
  "Parcel number: TEST-0001-0002",
  "Total tax due: $1,234.00",
  "Due date: March 15, 2027",
];

/** A PDF with real text on each page (`null` makes a page with only a box, like a scan). */
export async function makePdf(pages: (string[] | null)[]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([612, 792]);
    if (lines === null) page.drawRectangle({ x: 50, y: 600, width: 200, height: 80 });
    for (const [i, text] of (lines ?? []).entries()) {
      page.drawText(text, { x: 50, y: 700 - i * 24, size: 12, font });
    }
  }
  return new Uint8Array(await doc.save());
}

const ANSWERS = {
  tax_amount: { value: "1234.00", quote: "Total tax due: $1,234.00", page: 1 },
  due_date: { value: "2027-03-15", quote: "Due date: March 15, 2027", page: 1 },
  parcel_number: { value: "TEST-0001-0002", quote: "Parcel number: TEST-0001-0002", page: 1 },
};

/** A stand-in for the model that answers every read the same. It counts its calls. */
export class ScriptedTransport implements ModelTransport {
  calls = 0;
  requests: ModelRequest[] = [];

  constructor(private readonly answer: (call: number) => Record<string, unknown> = () => ANSWERS) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    this.calls += 1;
    const fields = this.answer(this.calls);
    return { text: JSON.stringify({ fields }), usage: { inputTokens: 1, outputTokens: 1 } };
  }
}

/** The demo workspace with live AI switched on and a scripted model behind it. */
export function liveRuntime(transport: ModelTransport = new ScriptedTransport()): DemoRuntime {
  return { ...createDemoRuntime({ env: {} }), mode: "live", transport };
}
