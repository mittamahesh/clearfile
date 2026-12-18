import { describe, expect, it } from "vitest";
import { readDocument } from "./read-document";
import { buildReadRequest, DEFAULT_READ_VARIANTS } from "./read-prompts";
import { RecordedTransport } from "./recorded-transport";
import { quoteOnUnsureLine, SCAN_REASON, UNSURE_LINE_PROBLEM } from "./scan-rule";
import { transcribeScan } from "./transcribe-scan";
import type { DocumentInput, DocumentPage, ModelTransport } from "./types";

const ESTIMATE = "Estimated recording fees: $320.00";
const FINAL = "Final recording fees: $358.00";

const answers = {
  fee_estimate: { value: "320.00", quote: ESTIMATE, page: 1 },
  fee_final: { value: "358.00", quote: FINAL, page: 2 },
};

function documentWith(pages: DocumentPage[]): DocumentInput {
  return { id: "scan-doc", kind: "recording-fees", pages };
}

function transportFor(doc: DocumentInput, reads: unknown[]): RecordedTransport {
  const transport = new RecordedTransport();
  reads.forEach((read, slot) => {
    const variant = DEFAULT_READ_VARIANTS[slot];
    if (!variant) throw new Error("slot");
    transport.record(buildReadRequest(doc, variant), JSON.stringify({ fields: read }));
  });
  return transport;
}

const unanimous = (read: unknown) => [read, read, read];

describe("a value read from a scanned page", () => {
  const scanned = documentWith([{ page: 1, lines: [ESTIMATE, FINAL], source: "scan" }]);
  const read = {
    fee_estimate: { value: "320.00", quote: ESTIMATE, page: 1 },
    fee_final: { value: "358.00", quote: FINAL, page: 1 },
  };

  it("is never accepted, even when all three reads agree and the quote is on the page", async () => {
    const result = await readDocument(scanned, transportFor(scanned, unanimous(read)));
    for (const key of ["fee_estimate", "fee_final"]) {
      expect(result.fields[key]).toMatchObject({
        status: "needs-human",
        value: null,
        reason: SCAN_REASON,
      });
    }
  });

  it("keeps the value, quote and page as the suggestion for one-click confirmation", async () => {
    const result = await readDocument(scanned, transportFor(scanned, unanimous(read)));
    const candidates = result.fields.fee_final?.candidates ?? [];
    expect(candidates).toHaveLength(3);
    for (const candidate of candidates) {
      expect(candidate).toMatchObject({ value: "358.00", quote: FINAL, page: 1, verified: true });
    }
  });

  it("states the reason in plain English", () => {
    expect(SCAN_REASON).toBe(
      "This value was read from a scanned page. A person must confirm it against the image.",
    );
  });

  it("keeps unknown as unknown", async () => {
    const result = await readDocument(scanned, transportFor(scanned, unanimous({})));
    expect(result.fields.fee_final).toMatchObject({
      status: "unknown",
      value: null,
      candidates: [],
    });
  });

  it("keeps the usual reason when the reads disagree", async () => {
    const other = {
      fee_final: { value: "359.00", quote: "Final recording fees: $359.00", page: 1 },
    };
    const result = await readDocument(scanned, transportFor(scanned, [read, other, read]));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.reason).not.toBe(SCAN_REASON);
  });

  it("holds the value even if only one of the three reads cited the scan page", async () => {
    const mixed = documentWith([
      { page: 1, lines: [FINAL], source: "text" },
      { page: 2, lines: [FINAL], source: "scan" },
    ]);
    const text = { fee_final: { value: "358.00", quote: FINAL, page: 1 } };
    const scan = { fee_final: { value: "358.00", quote: FINAL, page: 2 } };
    const result = await readDocument(mixed, transportFor(mixed, [text, scan, text]));
    expect(result.fields.fee_final).toMatchObject({ status: "needs-human", reason: SCAN_REASON });
  });
});

describe("a document with text pages and scan pages", () => {
  const mixed = documentWith([
    { page: 1, lines: [ESTIMATE], source: "text" },
    { page: 2, lines: [FINAL], source: "scan" },
  ]);

  it("accepts the value on the text page and holds the one on the scan page", async () => {
    const result = await readDocument(mixed, transportFor(mixed, unanimous(answers)));
    expect(result.fields.fee_estimate).toMatchObject({
      status: "accepted",
      value: "320.00",
      page: 1,
    });
    expect(result.fields.fee_final).toMatchObject({
      status: "needs-human",
      value: null,
      reason: SCAN_REASON,
    });
  });
});

describe("pages that say nothing about their source", () => {
  it("are text pages: accepted as before, with an explicit text source or none", async () => {
    for (const source of [undefined, "text" as const]) {
      const page: DocumentPage =
        source === undefined
          ? { page: 1, lines: [ESTIMATE, FINAL] }
          : { page: 1, lines: [ESTIMATE, FINAL], source };
      const doc = documentWith([page]);
      const read = {
        fee_estimate: { value: "320.00", quote: ESTIMATE, page: 1 },
        fee_final: { value: "358.00", quote: FINAL, page: 1 },
      };
      const result = await readDocument(doc, transportFor(doc, unanimous(read)));
      expect(result.fields.fee_final).toMatchObject({ status: "accepted", value: "358.00" });
      expect(result.fields.fee_estimate?.status).toBe("accepted");
    }
  });
});

describe("a line the two scan readings disagreed on", () => {
  const unsureLine = `[UNSURE] ${FINAL} | Final recording fees: $398.00`;
  const doc = documentWith([{ page: 1, lines: [ESTIMATE, unsureLine], source: "scan" }]);

  it("can never support a value, even a quote that is part of it", async () => {
    const read = { fee_final: { value: "358.00", quote: FINAL, page: 1 } };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.value).toBeNull();
    expect(result.fields.fee_final?.reason).toContain(UNSURE_LINE_PROBLEM);
    expect(result.fields.fee_final?.candidates[0]).toMatchObject({
      verified: false,
      problem: UNSURE_LINE_PROBLEM,
    });
  });

  it("can never support a value when the quote is the whole marked line", async () => {
    const read = { fee_final: { value: "358.00", quote: unsureLine, page: 1 } };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    expect(result.fields.fee_final?.candidates[0]?.problem).toBe(UNSURE_LINE_PROBLEM);
    expect(result.fields.fee_final?.status).toBe("needs-human");
  });

  it("holds the marked line even if the page is wrongly labelled as text", async () => {
    const wrong = documentWith([{ page: 1, lines: [unsureLine], source: "text" }]);
    const read = { fee_final: { value: "358.00", quote: FINAL, page: 1 } };
    const result = await readDocument(wrong, transportFor(wrong, unanimous(read)));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.value).toBeNull();
  });

  it("does not stop a value on another, clean line of the same page", async () => {
    const read = { fee_estimate: { value: "320.00", quote: ESTIMATE, page: 1 } };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    // Still held, because the page is a scan, but the quote itself was verified.
    expect(result.fields.fee_estimate?.candidates[0]?.verified).toBe(true);
    expect(result.fields.fee_estimate?.reason).toBe(SCAN_REASON);
  });
});

describe("a quote holding an unreadable character", () => {
  const line = "Final recording fees: $358.00 (ref ?)";

  it("is held for a person even when the page is labelled as text", async () => {
    const doc = documentWith([{ page: 1, lines: [line] }]);
    const read = { fee_final: { value: "358.00", quote: line, page: 1 } };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    expect(result.fields.fee_final).toMatchObject({
      status: "needs-human",
      value: null,
      reason: SCAN_REASON,
    });
    expect(result.fields.fee_final?.candidates[0]).toMatchObject({ value: "358.00", page: 1 });
  });
});

describe("quoteOnUnsureLine", () => {
  const doc = documentWith([
    { page: 1, lines: ["Clean line: $1.00", "[UNSURE] Odd line: $2.00 | Odd line: $3.00"] },
  ]);

  it("finds a quote inside a marked line, or one that carries the marker itself", () => {
    expect(quoteOnUnsureLine("Odd line: $2.00", doc, 1)).toBe(true);
    expect(quoteOnUnsureLine("[unsure] anything", doc, 1)).toBe(true);
    expect(quoteOnUnsureLine("Clean line: $1.00\nOdd line: $3.00", doc, 1)).toBe(true);
  });

  it("is false for a clean quote, a blank quote and a missing page", () => {
    expect(quoteOnUnsureLine("Clean line: $1.00", doc, 1)).toBe(false);
    expect(quoteOnUnsureLine("  \n ", doc, 1)).toBe(false);
    expect(quoteOnUnsureLine("Odd line: $2.00", doc, 9)).toBe(false);
  });
});

describe("from a picture to a held value, end to end with scripted models", () => {
  // The model reads the scan as $358.00 every time. Suppose the picture really says $368.00.
  const model = (transcript: (tier: string) => string[]): ModelTransport => ({
    async complete(request) {
      return {
        text: JSON.stringify({ lines: transcript(request.tier) }),
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

  it("holds a confidently wrong, unanimous number: three reads over one transcript never decide", async () => {
    const transcript = await transcribeScan(
      [{ page: 1, png }],
      model(() => [ESTIMATE, FINAL]),
    );
    expect(transcript.disagreed).toBe(0);
    const doc = documentWith([...transcript.pages]);
    const read = {
      fee_estimate: { value: "320.00", quote: ESTIMATE, page: 1 },
      fee_final: { value: "358.00", quote: FINAL, page: 1 },
    };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.reason).toBe(SCAN_REASON);
  });

  it("marks the disputed digit, so no value can be proved from that line", async () => {
    const transcript = await transcribeScan(
      [{ page: 1, png }],
      model((tier) => [ESTIMATE, tier === "standard" ? FINAL : "Final recording fees: $368.00"]),
    );
    expect(transcript.disagreed).toBe(1);
    const doc = documentWith([...transcript.pages]);
    expect(doc.pages[0]?.lines[1]).toBe(
      "[UNSURE] Final recording fees: $358.00 | Final recording fees: $368.00",
    );
    const read = { fee_final: { value: "358.00", quote: FINAL, page: 1 } };
    const result = await readDocument(doc, transportFor(doc, unanimous(read)));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.candidates[0]?.problem).toBe(UNSURE_LINE_PROBLEM);
  });
});
