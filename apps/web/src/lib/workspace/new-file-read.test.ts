import { CONTRACT_HAWTHORN, CONTRACT_WILLOW, type DocumentFixture } from "@clearfile/fixtures";
import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { INTAKE_MAX_BYTES } from "../intake-limits";
import { intakeModel } from "./intake-model";
import {
  MAX_PASTE_CHARS,
  NEW_FILE_LIVE_OFF_MESSAGE,
  pasteToPages,
  startFileFromText,
  startFileFromUpload,
} from "./new-file-read";
import { buildQueueItems } from "./queue-model";
import { buildReviewModel } from "./review-model";
import { liveRuntime, makePdf, ScriptedTransport } from "./test-pdf";
import { MAX_SCAN_PAGES } from "./upload-rules";

/** What a careful model would answer for a contract: each value copied from its printed line. */
function answersFor(doc: DocumentFixture): Record<string, unknown> {
  const line = (label: string) => {
    for (const page of doc.pages) {
      const found = page.lines.find((l) => l.startsWith(label));
      if (found !== undefined) return { line: found, page: page.page };
    }
    return null;
  };
  const answer = (label: string, value: (text: string) => string | null) => {
    const hit = line(label);
    return hit === null
      ? { value: null, quote: null, page: null }
      : { value: value(hit.line.slice(label.length).trim()), quote: hit.line, page: hit.page };
  };
  const money = (text: string) => text.replace(/[$,]/g, "");
  const MONTHS = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const date = (text: string) => {
    const m = /([A-Z][a-z]+) (\d+), (\d{4})/.exec(text);
    return m === null
      ? null
      : `${m[3]}-${String(MONTHS.indexOf(m[1] ?? "") + 1).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  };
  return {
    property_address: answer("Property address:", (t) => t),
    buyer_name: answer("Buyer:", (t) => t),
    seller_name: answer("Seller:", (t) => t),
    purchase_price: answer("Purchase price:", money),
    earnest_money: answer("Earnest money deposit:", money),
    contract_date: answer("Contract date:", date),
    closing_date: answer("Closing date:", date),
  };
}

const pdfOf = (doc: DocumentFixture) => makePdf(doc.pages.map((page) => [...page.lines]));
const contractTransport = (doc: DocumentFixture) =>
  new ScriptedTransport(() => answersFor(doc), { kind: "purchase-contract" });

describe("pasteToPages", () => {
  it("makes lines of plain text, a page at each form feed, with no blank lines or control marks", () => {
    expect(pasteToPages("  Line one \r\n\r\nLine\u0000two\n\fSecond page")).toEqual([
      ["Line one", "Line two"],
      ["Second page"],
    ]);
    expect(pasteToPages("\f \n\f")).toEqual([]);
  });
});

describe("startFileFromUpload", () => {
  it("makes a new file from the PDF, with the values of that document", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const bytes = await pdfOf(CONTRACT_WILLOW);
    const result = await startFileFromUpload(rt, rt.actAs("processor"), {
      fileName: "C:\\docs\\willow.pdf",
      bytes,
    });
    expect(result.ok).toBe(true);
    const id = result.fileId ?? "";
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    expect(file?.address).toBe("27 Willow Court, Round Rock, TX 78664");
    const model = intakeModel(rt.ctx, id);
    expect(model?.file.address).toBe("27 Willow Court, Round Rock, TX 78664");
    expect(model?.unresolved).toEqual([]);
    expect(model?.notice).toBeNull();
    expect(model?.review.title).toBe("willow.pdf");
    const price = model?.review.fields.find((f) => f.key === "purchase_price");
    expect(price).toMatchObject({ status: "accepted", display: "$389,500.00" });
    expect(price?.detail).toBe("Page 1: “Purchase price: $389,500.00”");
    expect(JSON.stringify(model)).not.toContain("Birch");
  });

  it("makes two files from two PDFs, each with its own values", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const pat = rt.actAs("processor");
    const first = await startFileFromUpload(rt, pat, {
      fileName: "a.pdf",
      bytes: await pdfOf(CONTRACT_WILLOW),
    });
    rt.transport = contractTransport(CONTRACT_HAWTHORN);
    const second = await startFileFromUpload(rt, pat, {
      fileName: "b.pdf",
      bytes: await pdfOf(CONTRACT_HAWTHORN),
    });
    expect(first.fileId).not.toBe(second.fileId);
    const addresses = [first, second].map(
      (r) => rt.ctx.store.files.get(rt.ctx.tenantId, r.fileId ?? "")?.address,
    );
    expect(addresses).toEqual([
      "27 Willow Court, Round Rock, TX 78664",
      "914 Hawthorn Lane, Georgetown, TX 78626",
    ]);
  });

  it("keeps the file with a person, and says so, when the AI service does not answer", async () => {
    const rt = liveRuntime(new ScriptedTransport(undefined, { kind: "fail" }));
    const result = await startFileFromUpload(rt, rt.actAs("processor"), {
      fileName: "willow.pdf",
      bytes: await pdfOf(CONTRACT_WILLOW),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/could not check/);
    const model = intakeModel(rt.ctx, result.fileId ?? "");
    expect(model?.file.address).toBe("New file (address to confirm)");
    expect(model?.notice).toBe(result.message);
    expect(model?.review.fields.every((f) => f.status === "unknown" && f.value === null)).toBe(
      true,
    );
    expect(model?.unresolved).toEqual([
      "Property address",
      "Buyer name",
      "Seller name",
      "Purchase price",
      "Closing date",
    ]);
    expect(buildQueueItems(rt.ctx).some((i) => i.id.startsWith("queue:unreadable:"))).toBe(true);
  });

  it("keeps a document of the wrong kind with a person, and invents nothing", async () => {
    const rt = liveRuntime(new ScriptedTransport(undefined, { kind: "tax-bill" }));
    const result = await startFileFromUpload(rt, rt.actAs("processor"), {
      fileName: "bill.pdf",
      bytes: await pdfOf(CONTRACT_WILLOW),
    });
    expect(result.message).toMatch(/does not look like a purchase contract/);
    const review = buildReviewModel(
      rt.ctx,
      intakeModel(rt.ctx, result.fileId ?? "")?.review.documentId ?? "",
    );
    expect(review?.fields.every((f) => f.value === null)).toBe(true);
  });

  it("keeps a scan with a person when too many pages are pictures, and never auto-accepts a scanned value", async () => {
    const tooMany = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const held = await startFileFromUpload(tooMany, tooMany.actAs("processor"), {
      fileName: "scan.pdf",
      bytes: await makePdf(Array.from({ length: MAX_SCAN_PAGES + 1 }, () => null)),
    });
    expect(held.ok).toBe(true);
    expect(held.message).toMatch(/too many to read here/);
    // One scanned page, transcribed by the scripted model: values from it always wait.
    const rt = liveRuntime(
      new ScriptedTransport(() => answersFor(CONTRACT_WILLOW), {
        kind: "purchase-contract",
        scan: () => [...(CONTRACT_WILLOW.pages[0]?.lines ?? [])],
      }),
    );
    const scanned = await startFileFromUpload(rt, rt.actAs("processor"), {
      fileName: "scan.pdf",
      bytes: await makePdf([null]),
    });
    const model = intakeModel(rt.ctx, scanned.fileId ?? "");
    expect(model?.review.fields.some((f) => f.status === "accepted")).toBe(false);
    expect(scanned.message).toMatch(/scanned pages always wait for you/);
  });

  it("turns away what it cannot read before anything is made", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const pat = rt.actAs("processor");
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const pdf = await pdfOf(CONTRACT_WILLOW);
    const refusals = await Promise.all([
      startFileFromUpload(rt, pat, { fileName: "a.pdf", bytes: new Uint8Array(0) }),
      startFileFromUpload(rt, pat, {
        fileName: "a.pdf",
        bytes: new Uint8Array(INTAKE_MAX_BYTES + 1),
      }),
      startFileFromUpload(rt, pat, {
        fileName: "a.docx",
        bytes: new TextEncoder().encode("PK word"),
      }),
      startFileFromUpload(rt, pat, { fileName: "a.JPG", bytes: new TextEncoder().encode("jpeg") }),
      startFileFromUpload(rt, pat, {
        fileName: "a.txt",
        bytes: new TextEncoder().encode("plain text"),
      }),
      startFileFromUpload(rt, pat, {
        fileName: "a.pdf",
        bytes: new TextEncoder().encode("%PDF-1.7 broken"),
      }),
      startFileFromUpload(rt, rt.users.client, { fileName: "a.pdf", bytes: pdf }),
    ]);
    expect(refusals.map((r) => r.ok)).toEqual(Array(7).fill(false));
    expect(refusals.map((r) => r.message)).toEqual([
      "Choose a PDF to upload.",
      "That file is too big for this server. Use a PDF under 4 MB for now.",
      "Word files are not read yet. Save the contract as a PDF, paste its text, or type the details.",
      "Photos are not read yet. Upload a PDF, paste the text, or type the details.",
      "Only PDF files can be read. This file is not a PDF, so it was not read.",
      "The file is not a valid PDF, or it is damaged. Ask for a fresh copy.",
      "A client cannot start a file.",
    ]);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("says live AI is off in the demo, and offers the sample or typing", async () => {
    const rt = createDemoRuntime({ env: {} });
    const result = await startFileFromUpload(rt, rt.actAs("processor"), {
      fileName: "a.pdf",
      bytes: await pdfOf(CONTRACT_WILLOW),
    });
    expect(result).toEqual({ ok: false, message: NEW_FILE_LIVE_OFF_MESSAGE });
    expect(NEW_FILE_LIVE_OFF_MESSAGE).toMatch(/Live AI is off.*sample contract.*type the details/);
  });
});

describe("startFileFromText", () => {
  const pasted = (doc: DocumentFixture) => doc.pages.map((p) => p.lines.join("\n")).join("\f");

  it("makes a new file from pasted text, named Pasted text", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_HAWTHORN));
    const result = await startFileFromText(rt, rt.actAs("closer"), {
      text: pasted(CONTRACT_HAWTHORN),
    });
    expect(result.ok).toBe(true);
    const model = intakeModel(rt.ctx, result.fileId ?? "");
    expect(model?.file.address).toBe("914 Hawthorn Lane, Georgetown, TX 78626");
    expect(model?.review.title).toBe("Pasted text");
  });

  it("leaves a smudged value unknown, never zero", async () => {
    const smudged = pasted(CONTRACT_HAWTHORN).replace("$512,000.00", "$5?2,000.00");
    const rt = liveRuntime(
      new ScriptedTransport(
        () => ({
          ...answersFor(CONTRACT_HAWTHORN),
          purchase_price: { value: null, quote: null, page: null },
        }),
        { kind: "purchase-contract" },
      ),
    );
    const result = await startFileFromText(rt, rt.actAs("processor"), { text: smudged });
    const model = intakeModel(rt.ctx, result.fileId ?? "");
    const price = model?.review.fields.find((f) => f.key === "purchase_price");
    expect(price).toMatchObject({ status: "unknown", value: null, display: "Unknown" });
    expect(model?.unresolved).toEqual(["Purchase price"]);
  });

  it("checks the text first: too short, too long, nothing but blanks, demo, a client", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const pat = rt.actAs("processor");
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const messages = [
      (await startFileFromText(rt, pat, { text: "hi" })).message,
      (await startFileFromText(rt, pat, { text: "x".repeat(MAX_PASTE_CHARS + 1) })).message,
      (await startFileFromText(rt, pat, { text: `${"\f".repeat(50)}\n\n\n` })).message,
      (
        await startFileFromText(createDemoRuntime({ env: {} }), pat, {
          text: pasted(CONTRACT_WILLOW),
        })
      ).message,
      (await startFileFromText(rt, rt.users.client, { text: pasted(CONTRACT_WILLOW) })).message,
    ];
    expect(messages).toEqual([
      "That is too short to be a contract. Paste more of the text.",
      "That text is too long to read here. Paste the part with the deal details.",
      "That is too short to be a contract. Paste more of the text.",
      NEW_FILE_LIVE_OFF_MESSAGE,
      "A client cannot start a file.",
    ]);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("stops at the daily limit without making a file", async () => {
    const rt = liveRuntime(contractTransport(CONTRACT_WILLOW));
    const previous = process.env.AI_UPLOADS_PER_DAY;
    process.env.AI_UPLOADS_PER_DAY = "0";
    try {
      const result = await startFileFromText(rt, rt.actAs("processor"), {
        text: pasted(CONTRACT_WILLOW),
      });
      expect(result.message).toMatch(/daily limit/);
      expect(result.fileId).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.AI_UPLOADS_PER_DAY;
      else process.env.AI_UPLOADS_PER_DAY = previous;
    }
  });
});
