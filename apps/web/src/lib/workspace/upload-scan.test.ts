import { transcribeScan } from "@clearfile/ai";
import { renderPageToPng } from "@clearfile/docs";
import { TYPE_MISMATCH_MESSAGE, TYPE_UNCHECKED_MESSAGE } from "@clearfile/workflows";
import { describe, expect, it, vi } from "vitest";
import { buildFileDetail } from "./file-model";
import { buildQueueItems } from "./queue-model";
import { buildReviewModel } from "./review-model";
import { liveRuntime, makePdf, ScriptedTransport, TAX_BILL_LINES } from "./test-pdf";
import { uploadPdf } from "./upload";
import { MAX_SCAN_PAGES } from "./upload-rules";
import {
  RENDER_FAILED_MESSAGE,
  TOO_MANY_SCANS_MESSAGE,
  TRANSCRIBE_FAILED_MESSAGE,
} from "./upload-scan";

// The real picture drawing and the real transcription, except where a test needs them to fail in
// a way a real file or a scripted model cannot show.
vi.mock("@clearfile/docs", async (original) => {
  const real = await original<typeof import("@clearfile/docs")>();
  return { ...real, renderPageToPng: vi.fn(real.renderPageToPng) };
});
vi.mock("@clearfile/ai", async (original) => {
  const real = await original<typeof import("@clearfile/ai")>();
  return { ...real, transcribeScan: vi.fn(real.transcribeScan) };
});

const FILE = "file-123-maple";
const base = { fileId: FILE, kind: "tax-bill", fileName: "bill.pdf" };
const SCAN_REASON =
  "This value was read from a scanned page. A person must confirm it against the image.";
const SCANNED = ["Second page, scanned", "Total tax due: $1,234.00", "Due date: March 15, 2027"];

const documentsOf = (rt: ReturnType<typeof liveRuntime>) =>
  rt.ctx.store.documents.list(rt.ctx.tenantId).filter((d) => d.id.startsWith("doc-upload-"));

/** Reads that quote the scanned second page for the amount, and the typed first page for the rest. */
const answers = () => ({
  tax_amount: { value: "1234.00", quote: "Total tax due: $1,234.00", page: 2 },
  due_date: { value: "2027-03-15", quote: "Due date: March 15, 2027", page: 1 },
  parcel_number: { value: "TEST-0001-0002", quote: "Parcel number: TEST-0001-0002", page: 1 },
});

describe("a PDF with a scanned page", () => {
  it("draws the page, has it transcribed twice, and never accepts a value from it", async () => {
    const transport = new ScriptedTransport(answers, { scan: () => SCANNED });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({
      ok: true,
      message:
        "Read three times. 2 of 3 values accepted, the rest wait for you. Values from scanned pages always wait for you.",
    });
    // One page, two independent transcriptions, one type check, three reads.
    expect([transport.scans, transport.kindChecks, transport.reads]).toEqual([2, 1, 3]);
    // The picture really went out as a PNG, and only in the transcription requests.
    const pictures = transport.requests.flatMap((request) =>
      request.messages.flatMap((m) =>
        typeof m.content === "string" ? [] : m.content.filter((part) => part.type === "image"),
      ),
    );
    expect(pictures).toHaveLength(2);
    expect(pictures[0]).toMatchObject({ type: "image", mediaType: "image/png" });
    expect(pictures[0]?.type === "image" && pictures[0].data.startsWith("iVBOR")).toBe(true);

    const [doc] = documentsOf(rt);
    // The transcript is kept like any text; the second page now has lines.
    expect(doc?.pages[1]).toEqual(SCANNED);
    expect(rt.ctx.ledger.docMeta[doc?.id ?? ""]?.upload?.scanPages).toEqual([2]);
    const review = buildReviewModel(rt.ctx, doc?.id ?? "");
    expect(review?.pages.map((p) => p.scan)).toEqual([false, true]);
    const amount = review?.fields.find((f) => f.key === "tax_amount");
    expect(amount).toMatchObject({
      status: "needs-human",
      value: null,
      display: "Unknown",
      detail: SCAN_REASON,
    });
    // A person can confirm it with one click: the candidates keep the quote and the page.
    expect(amount?.candidates.filter((c) => c.verified && c.page === 2)).toHaveLength(3);
    expect(review?.fields.find((f) => f.key === "parcel_number")?.status).toBe("accepted");
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === doc?.id);
    expect(row).toMatchObject({ read: true, status: { tone: "review" } });
  });

  it("keeps no picture anywhere: only the lines are stored", async () => {
    const transport = new ScriptedTransport(answers, { scan: () => SCANNED });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    const kept = JSON.stringify([
      rt.ctx.store.documents.list(rt.ctx.tenantId),
      rt.ctx.ledger,
      rt.ctx.audit.list(rt.ctx.tenantId),
    ]);
    expect(kept).not.toContain("iVBOR");
    expect(kept).not.toContain("JVBER");
  });

  it("marks a line where the two transcriptions differ, and no quote on it can prove a value", async () => {
    const transport = new ScriptedTransport(answers, {
      scan: (_page, version) => [
        "Second page, scanned",
        version === 1 ? "Total tax due: $1,234.00" : "Total tax due: $1,284.00",
        "Due date: March 15, 2027",
      ],
    });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    const [doc] = documentsOf(rt);
    expect(doc?.pages[1]?.[1]).toBe("[UNSURE] Total tax due: $1,234.00 | Total tax due: $1,284.00");
    const amount = buildReviewModel(rt.ctx, doc?.id ?? "")?.fields.find(
      (f) => f.key === "tax_amount",
    );
    expect(amount?.status).not.toBe("accepted");
    expect(amount?.value).toBeNull();
  });

  it("reads exactly the limit of scanned pages", async () => {
    const transport = new ScriptedTransport(undefined, { scan: () => ["A page", "Nothing more"] });
    const rt = liveRuntime(transport);
    const bytes = await makePdf(Array.from({ length: MAX_SCAN_PAGES }, () => null));
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result.ok).toBe(true);
    expect(transport.scans).toBe(MAX_SCAN_PAGES * 2);
  });

  it("keeps a PDF with too many scanned pages with a person, and asks no model", async () => {
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf(Array.from({ length: MAX_SCAN_PAGES + 1 }, () => null));
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: true, message: TOO_MANY_SCANS_MESSAGE });
    expect(TOO_MANY_SCANS_MESSAGE).toBe(
      "This PDF has more than 10 scanned pages, which is too many to read here. A person must read it.",
    );
    expect(transport.calls).toBe(0);
    expect(vi.mocked(renderPageToPng)).not.toHaveBeenCalled();
    const [doc] = documentsOf(rt);
    expect(doc?.pages).toHaveLength(MAX_SCAN_PAGES + 1);
    expect(doc?.pages.every((lines) => lines.length === 0)).toBe(true);
    expect(rt.ctx.ledger.readings[doc?.id ?? ""]).toBeUndefined();
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === doc?.id);
    expect(row).toMatchObject({
      status: { tone: "review", label: "Needs a person" },
      note: TOO_MANY_SCANS_MESSAGE,
      readable: false,
    });
  });

  it("keeps the file with a person when a page cannot be drawn, and never shows the library's words", async () => {
    vi.mocked(renderPageToPng).mockRejectedValueOnce(new Error("canvas exploded SECRET-WORDS"));
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: true, message: RENDER_FAILED_MESSAGE });
    expect(JSON.stringify(result)).not.toContain("SECRET-WORDS");
    expect(transport.calls).toBe(0);
    const [doc] = documentsOf(rt);
    expect(rt.ctx.ledger.docMeta[doc?.id ?? ""]?.needsPerson).toBe(RENDER_FAILED_MESSAGE);
    expect(doc?.pages.every((lines) => lines.length === 0)).toBe(true);
    const item = buildQueueItems(rt.ctx).find((i) => i.id.startsWith("queue:unreadable:"));
    expect(item?.summary).toBe(`bill.pdf: ${RENDER_FAILED_MESSAGE}`);
  });

  it("keeps the file with a person when the model cannot read a page, and reads nothing else", async () => {
    const transport = new ScriptedTransport(undefined, { scan: () => "fail" });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: true, message: TRANSCRIBE_FAILED_MESSAGE });
    expect([transport.kindChecks, transport.reads]).toEqual([0, 0]);
    const [doc] = documentsOf(rt);
    expect(rt.ctx.ledger.docMeta[doc?.id ?? ""]?.needsPerson).toBe(TRANSCRIBE_FAILED_MESSAGE);
    expect(rt.ctx.ledger.readings[doc?.id ?? ""]).toBeUndefined();
  });

  it("gives up on the whole document when only one of two transcriptions of a page fails", async () => {
    const transport = new ScriptedTransport(undefined, {
      scan: (_page, version) => (version === 2 ? "fail" : SCANNED),
    });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: true, message: TRANSCRIBE_FAILED_MESSAGE });
    expect(transport.reads).toBe(0);
  });

  it("keeps the file with a person when the transcription code itself throws", async () => {
    vi.mocked(transcribeScan).mockRejectedValueOnce(new RangeError("odd SECRET-WORDS"));
    const rt = liveRuntime();
    const bytes = await makePdf([null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: true, message: TRANSCRIBE_FAILED_MESSAGE });
    expect(documentsOf(rt)).toHaveLength(1);
  });

  it("says something plain, and keeps what was stored, if anything unexpected is thrown", async () => {
    const rt = liveRuntime();
    rt.ctx.deps.newId = () => {
      throw new Error("no ids SECRET-WORDS");
    };
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({
      ok: false,
      message: "Something went wrong reading this file. Nothing was kept. Try again.",
    });
  });
});

describe("the document type check", () => {
  it("refuses a document that is another kind, reads nothing, and keeps it with a person", async () => {
    const transport = new ScriptedTransport(undefined, { kind: "payoff-letter" });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: false, message: TYPE_MISMATCH_MESSAGE });
    expect(TYPE_MISMATCH_MESSAGE).toBe(
      "This looks like a different kind of document than you chose, so nothing was read. Choose the right kind and upload again.",
    );
    expect([transport.kindChecks, transport.reads]).toEqual([1, 0]);
    const [doc] = documentsOf(rt);
    expect(rt.ctx.ledger.readings[doc?.id ?? ""]).toBeUndefined();
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === doc?.id);
    expect(row).toMatchObject({
      name: "bill.pdf",
      status: { tone: "review", label: "Needs a person" },
      note: TYPE_MISMATCH_MESSAGE,
      readable: false,
    });
    expect(doc?.pages.every((lines) => lines.length === 0)).toBe(true);
  });

  it("refuses a document that is none of the known kinds", async () => {
    const rt = liveRuntime(new ScriptedTransport(undefined, { kind: "other" }));
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: false, message: TYPE_MISMATCH_MESSAGE });
  });

  it("fails closed when the check itself fails: nothing is read", async () => {
    const transport = new ScriptedTransport(undefined, { kind: "fail" });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: false, message: TYPE_UNCHECKED_MESSAGE });
    expect(transport.reads).toBe(0);
    expect(documentsOf(rt)).toHaveLength(1);
  });

  it("checks a scan's transcript too, so a wrong kind is caught after the pictures are read", async () => {
    const transport = new ScriptedTransport(undefined, {
      kind: "assessor-record",
      scan: () => SCANNED,
    });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({ ok: false, message: TYPE_MISMATCH_MESSAGE });
    expect([transport.scans, transport.reads]).toEqual([2, 0]);
  });
});
