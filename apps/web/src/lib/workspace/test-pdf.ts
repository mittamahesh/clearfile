import {
  BUNDLE_SYSTEM_START,
  type ContentPart,
  type ModelRequest,
  type ModelResponse,
  type ModelTransport,
} from "@clearfile/ai";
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

/** What the scripted model says besides the three reads. */
export type Script = {
  /** The answer to "what kind of document is this?". "fail" makes the call fail. Default tax-bill. */
  kind?: string;
  /** Make the three reads fail (the type check and transcriptions still answer). */
  readsFail?: boolean;
  /** The lines it sees on a scanned page, for the first or second transcription. "fail" fails. */
  scan?: (page: number, version: 1 | 2) => string[] | "fail";
};

const textOf = (request: ModelRequest): string =>
  request.messages
    .flatMap((m): ContentPart[] =>
      typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content,
    )
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("\n");

const hasImage = (request: ModelRequest): boolean =>
  request.messages.some(
    (m) => typeof m.content !== "string" && m.content.some((part) => part.type === "image"),
  );

/**
 * A stand-in for the model. It tells the three kinds of call apart (a type check, a transcription
 * of a picture, a read), answers each from its script, and counts them.
 */
export class ScriptedTransport implements ModelTransport {
  calls = 0;
  reads = 0;
  kindChecks = 0;
  scans = 0;
  requests: ModelRequest[] = [];

  constructor(
    private readonly answer: (call: number) => Record<string, unknown> = () => ANSWERS,
    private readonly script: Script = {},
  ) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    this.calls += 1;
    const usage = { inputTokens: 1, outputTokens: 1 };
    if (hasImage(request)) {
      this.scans += 1;
      const page = Number(/page (\d+)/i.exec(textOf(request))?.[1] ?? 0);
      const lines = this.script.scan?.(page, request.tier === "hard" ? 2 : 1) ?? [];
      if (lines === "fail") throw new Error("the scripted model is down");
      return { text: JSON.stringify({ lines }), usage };
    }
    if (textOf(request).includes("What kind of document is this?")) {
      this.kindChecks += 1;
      const kind = this.script.kind ?? "tax-bill";
      if (kind === "fail") throw new Error("the scripted model is down");
      return { text: JSON.stringify({ kind, description: "scripted" }), usage };
    }
    this.reads += 1;
    if (this.script.readsFail) throw new Error("the scripted model is down");
    return { text: JSON.stringify({ fields: this.answer(this.reads) }), usage };
  }
}

/** The demo workspace with live AI switched on and a scripted model behind it. */
export function liveRuntime(transport: ModelTransport = new ScriptedTransport()): DemoRuntime {
  return { ...createDemoRuntime({ env: {} }), mode: "live", transport };
}

export type BundleAnswer = { kind: string; label: string; startsNewDocument: boolean };

/** A made-up document a {@link StackTransport} knows: a line only it prints, its kind and what a careful reader copies. */
export type StackDoc = { marker: string; kind: string; fields: Record<string, unknown> };

/**
 * A recorded stand-in for the model that knows a stack of made-up documents by one printed line.
 * It answers the type check with the document's kind ("other" for a document it does not know), and
 * each read with the answer written for that document. Nothing is guessed and nothing leaves the
 * machine; it counts what it is asked.
 */
export class StackTransport implements ModelTransport {
  kindChecks = 0;
  bundleChecks = 0;
  reads = 0;
  requests: ModelRequest[] = [];

  /**
   * `bundle` says where documents start, from the first line of each page it is shown. Without it
   * the transport finds one document, the way a model does for a single document.
   */
  constructor(
    private readonly docs: readonly StackDoc[],
    private readonly bundle: (firstLines: string[]) => BundleAnswer[] = (lines) =>
      lines.map(() => ({ kind: "other", label: "document", startsNewDocument: false })),
  ) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    const usage = { inputTokens: 1, outputTokens: 1 };
    const text = textOf(request);
    if (request.system.startsWith(BUNDLE_SYSTEM_START)) {
      this.bundleChecks += 1;
      const firsts = [...text.matchAll(/=== Page (\d+) ===\n([^\n]*)/g)].map((m) => m[2] ?? "");
      const pages = [...text.matchAll(/=== Page (\d+) ===/g)].map((m) => Number(m[1]));
      const answers = this.bundle(firsts);
      return {
        text: JSON.stringify({ pages: pages.map((page, i) => ({ page, ...answers[i] })) }),
        usage,
      };
    }
    const doc = this.docs.find((entry) => text.includes(entry.marker));
    if (text.includes("What kind of document is this?")) {
      this.kindChecks += 1;
      return {
        text: JSON.stringify({ kind: doc?.kind ?? "other", description: "scripted" }),
        usage,
      };
    }
    this.reads += 1;
    return { text: JSON.stringify({ fields: doc?.fields ?? {} }), usage };
  }
}
