import { PdfLimitError, PdfReadError, pdfToPages } from "@clearfile/docs";
import { createDemoRuntime } from "@clearfile/workflows";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { fileActivity } from "./activity";
import { buildFileDetail } from "./file-model";
import { buildQueueItems } from "./queue-model";
import { buildReviewModel } from "./review-model";
import { liveRuntime, makePdf, ScriptedTransport, TAX_BILL_LINES } from "./test-pdf";
import { cleanFileName, looksLikePdf, uploadPdf } from "./upload";
import { LIVE_OFF_MESSAGE, MAX_UPLOAD_BYTES } from "./upload-rules";

// The real reader, except where a test needs it to fail in a way a real file cannot show.
vi.mock("@clearfile/docs", async (original) => {
  const real = await original<typeof import("@clearfile/docs")>();
  return { ...real, pdfToPages: vi.fn(real.pdfToPages) };
});

const FILE = "file-123-maple";
const base = { fileId: FILE, kind: "tax-bill", fileName: "bill.pdf" };
const uploadedIds = (rt: ReturnType<typeof liveRuntime>) =>
  rt.ctx.store.documents
    .list(rt.ctx.tenantId)
    .filter((d) => d.id.startsWith("doc-upload-"))
    .map((d) => d.id);

describe("uploadPdf in live mode", () => {
  it("reads the PDF three times and shows accepted fields with their quote and page", async () => {
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({
      ok: true,
      message: "Read three times. 3 of 3 values accepted, the rest wait for you.",
    });
    expect(transport.calls).toBe(3);
    const [id = ""] = uploadedIds(rt);
    const review = buildReviewModel(rt.ctx, id);
    expect(review?.title).toBe("bill.pdf");
    const amount = review?.fields.find((f) => f.key === "tax_amount");
    expect(amount).toMatchObject({
      status: "accepted",
      value: "1234.00",
      detail: "Page 1: “Total tax due: $1,234.00”",
      reads: { agree: 3, of: 3 },
    });
    expect(review?.fields.every((f) => f.status === "accepted")).toBe(true);
    const actions = rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action);
    expect(actions).toContain("document.uploaded");
    expect(actions).toContain("document.read");
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === id);
    expect(row).toMatchObject({ name: "bill.pdf", read: true, from: "Added by staff" });
  });

  it("sends a value to a person when the reads disagree or the quote is not on the page", async () => {
    const wrong = { value: "9999.00", quote: "Total tax due: $9,999.00", page: 1 };
    const transport = new ScriptedTransport((call) => ({
      tax_amount:
        call === 1 ? wrong : { value: "1234.00", quote: "Total tax due: $1,234.00", page: 1 },
      due_date: { value: "2027-03-15", quote: "Due date: March 15, 2027", page: 1 },
    }));
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("closer"), { ...base, bytes });
    expect(result.message).toBe("Read three times. 1 of 3 values accepted, the rest wait for you.");
    const [id = ""] = uploadedIds(rt);
    const review = buildReviewModel(rt.ctx, id);
    expect(review?.fields.find((f) => f.key === "tax_amount")).toMatchObject({
      status: "needs-human",
      value: null,
      display: "Unknown",
    });
    expect(review?.fields.find((f) => f.key === "parcel_number")).toMatchObject({
      status: "unknown",
      value: null,
    });
    expect(review?.counts).toEqual({ accepted: 1, needsPerson: 2 });
  });

  it("says so when no read got an answer, and still keeps every value for a person", async () => {
    const failing = {
      complete: async () => {
        throw new Error("down");
      },
    };
    const rt = liveRuntime(failing);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("manager"), { ...base, bytes });
    expect(result).toEqual({
      ok: false,
      message:
        "The AI service did not answer, so none of the values were read. They wait for a person.",
    });
  });

  it("does not call a model for a scan, and puts it with a person with the plain message", async () => {
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({
      ok: true,
      message:
        "This PDF has pages with no readable text (a scan). It cannot be read automatically yet.",
    });
    expect(transport.calls).toBe(0);
    const [id = ""] = uploadedIds(rt);
    // Not even the readable page is kept: a scan stores no text at all.
    expect(rt.ctx.store.documents.get(rt.ctx.tenantId, id)?.pages).toEqual([[], []]);
    expect(rt.ctx.ledger.readings[id]).toBeUndefined();
    const row = buildFileDetail(rt.ctx, FILE)?.documents.find((d) => d.id === id);
    expect(row).toMatchObject({
      name: "bill.pdf",
      readable: false,
      read: false,
      status: { tone: "review", label: "Needs a person" },
      note: "This PDF has pages with no readable text (a scan). It cannot be read automatically yet.",
    });
    expect(rt.ctx.ledger.assignments[`queue:unreadable:${id}`]).toBeDefined();
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).not.toContain("document.read");
  });
});

describe("what the rest of the app shows for an upload", () => {
  it("lists the upload and the read in the file's activity by file name", async () => {
    const rt = liveRuntime();
    const bytes = await makePdf([TAX_BILL_LINES]);
    await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    const texts = fileActivity(rt.ctx, FILE).map((entry) => entry.text);
    expect(texts).toContain("Uploaded bill.pdf.");
    expect(texts).toContain("Read the bill.pdf three times. 3 of 3 values were accepted.");
  });

  it("puts a scan in the queue as something only a person can do, linked to the documents", async () => {
    const rt = liveRuntime();
    const bytes = await makePdf([null]);
    await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    const item = buildQueueItems(rt.ctx).find((i) => i.id.startsWith("queue:unreadable:"));
    expect(item).toMatchObject({
      fileId: FILE,
      reason: "unreadable",
      ownerName: "Pat Processor",
      actionLabel: "Open the file",
      href: `/files/${FILE}#docs`,
      summary:
        "bill.pdf: This PDF has pages with no readable text (a scan). It cannot be read automatically yet.",
    });
  });

  it("names an unread conflict document by its file name", async () => {
    const rt = liveRuntime(new ScriptedTransport(() => ({})));
    const bytes = await makePdf([TAX_BILL_LINES]);
    await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    const [id = ""] = uploadedIds(rt);
    expect(buildReviewModel(rt.ctx, id)?.title).toBe("bill.pdf");
  });
});

describe("uploadPdf refusals", () => {
  const refuses = async (
    rt: ReturnType<typeof liveRuntime>,
    input: Parameters<typeof uploadPdf>[2],
    message: string,
    as: "processor" | "client" = "processor",
  ) => {
    const actor = as === "client" ? rt.users.client : rt.actAs("processor");
    expect(await uploadPdf(rt, actor, input)).toEqual({ ok: false, message });
    expect(uploadedIds(rt)).toEqual([]);
    expect((rt.transport as ScriptedTransport).calls).toBe(0);
  };

  it("refuses a client", async () => {
    const rt = liveRuntime();
    await refuses(
      rt,
      { ...base, bytes: await makePdf([TAX_BILL_LINES]) },
      "A client cannot upload documents.",
      "client",
    );
  });

  it("refuses a file that is not on the system", async () => {
    const rt = liveRuntime();
    await refuses(
      rt,
      { ...base, fileId: "nope", bytes: await makePdf([TAX_BILL_LINES]) },
      "That file was not found.",
    );
  });

  it("refuses when no kind, or an unknown kind, is chosen", async () => {
    const rt = liveRuntime();
    const bytes = await makePdf([TAX_BILL_LINES]);
    for (const kind of ["", "closing-disclosure"]) {
      await refuses(rt, { ...base, kind, bytes }, "Choose what kind of document this is.");
    }
  });

  it("refuses an empty choice", async () => {
    await refuses(liveRuntime(), { ...base, bytes: new Uint8Array(0) }, "Choose a PDF to upload.");
  });

  it("refuses a file that is not a PDF, whatever its name says", async () => {
    const bytes = new TextEncoder().encode("Plain text pretending to be a PDF. SECRET-WORDS");
    await refuses(
      liveRuntime(),
      { ...base, fileName: "really.pdf", bytes },
      "Only PDF files can be uploaded. This file is not a PDF, so it was not read.",
    );
  });

  it("accepts a PDF whatever its name says", async () => {
    const rt = liveRuntime();
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), {
      ...base,
      fileName: "notes.txt",
      bytes,
    });
    expect(result.ok).toBe(true);
  });

  it("refuses a file over 25 MB before reading any of it", async () => {
    const bytes = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    bytes.set(new TextEncoder().encode("%PDF-1.7"));
    await refuses(
      liveRuntime(),
      { ...base, bytes },
      "This file is over 25 MB, which is the limit. It was not read.",
    );
  });

  it("refuses a PDF with more than 60 pages", async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 61; i++) doc.addPage();
    await refuses(
      liveRuntime(),
      { ...base, bytes: await doc.save() },
      "This PDF has more than 60 pages, which is over the limit. It was not read.",
    );
  });

  it("refuses a damaged PDF", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\nthis is not really a pdf SECRET-WORDS");
    await refuses(
      liveRuntime(),
      { ...base, bytes },
      "The file is not a valid PDF, or it is damaged. Ask for a fresh copy.",
    );
  });

  it("refuses a password-protected PDF with the reader's own plain message", async () => {
    const message =
      "The PDF is password protected. Remove the password or ask for an unprotected copy.";
    vi.mocked(pdfToPages).mockRejectedValueOnce(new PdfReadError("password-protected", message));
    const rt = liveRuntime();
    const bytes = await makePdf([TAX_BILL_LINES]);
    expect(await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes })).toEqual({
      ok: false,
      message,
    });
    expect(uploadedIds(rt)).toEqual([]);
  });

  it("gives a plain message for a time-out, and never repeats an unexpected message", async () => {
    vi.mocked(pdfToPages)
      .mockRejectedValueOnce(new PdfLimitError("time", "took longer than 30000 ms"))
      .mockRejectedValueOnce(new PdfLimitError("bytes", "The file is 1 bytes"))
      .mockRejectedValueOnce(new Error("Invalid object at SECRET-WORDS"));
    const rt = liveRuntime();
    const bytes = await makePdf([TAX_BILL_LINES]);
    const messages: string[] = [];
    for (let i = 0; i < 3; i++) {
      messages.push((await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes })).message);
    }
    expect(messages).toEqual([
      "Reading this PDF took too long, so it was stopped. It was not read.",
      "This file is over 25 MB, which is the limit. It was not read.",
      "Something went wrong reading this file. Nothing was kept. Try again.",
    ]);
  });
});

describe("uploadPdf with live AI off (the recorded demo)", () => {
  it("keeps the PDF unread and stores nothing", async () => {
    const rt = createDemoRuntime({ env: {} });
    expect(rt.mode).toBe("recorded");
    const before = rt.ctx.audit.list(rt.ctx.tenantId).length;
    const bytes = await makePdf([TAX_BILL_LINES]);
    const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes });
    expect(result).toEqual({
      ok: false,
      message: "Live AI is off, so this demo can only read its sample documents.",
    });
    expect(result.message).toBe(LIVE_OFF_MESSAGE);
    expect(
      rt.ctx.store.documents.list(rt.ctx.tenantId).some((d) => d.id.startsWith("doc-upload-")),
    ).toBe(false);
    expect(Object.keys(rt.ctx.ledger.readings).some((id) => id.startsWith("doc-upload-"))).toBe(
      false,
    );
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("still refuses a file that is not a PDF in the words about the file type", async () => {
    const rt = createDemoRuntime({ env: {} });
    const result = await uploadPdf(rt, rt.actAs("processor"), {
      ...base,
      bytes: new TextEncoder().encode("hello"),
    });
    expect(result.message).toMatch(/^Only PDF files/);
  });
});

describe("helpers", () => {
  it("looksLikePdf checks the signature, not the name", () => {
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.4"))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("%PDF"))).toBe(false);
    expect(looksLikePdf(new TextEncoder().encode("<html>"))).toBe(false);
  });

  it("cleanFileName drops folders and control characters and caps the length", () => {
    expect(cleanFileName("C:\\Users\\me\\bill.pdf")).toBe("bill.pdf");
    expect(cleanFileName("../../etc/bill.pdf")).toBe("bill.pdf");
    expect(cleanFileName("a\u0000b\nc.pdf")).toBe("a b c.pdf");
    expect(cleanFileName("   ")).toBe("document.pdf");
    expect(cleanFileName("")).toBe("document.pdf");
    expect(cleanFileName(`${"x".repeat(150)}.pdf`)).toHaveLength(100);
  });
});
