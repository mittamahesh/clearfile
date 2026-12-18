import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PdfLimitError, PdfReadError, renderPageToPng } from "./index";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Synthetic scans only. A "scan" here is a picture with a black block on white: it has no text
// layer, which is exactly what a scanned page looks like to the PDF reader.
async function blockPng(): Promise<Uint8Array> {
  const canvas = createCanvas(200, 100);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 200, 100);
  context.fillStyle = "#000000";
  context.fillRect(0, 0, 100, 100);
  return new Uint8Array(canvas.toBuffer("image/png"));
}

async function makeScanPdf(
  pageCount = 1,
  size: [number, number] = [612, 792],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(await blockPng());
  for (let n = 0; n < pageCount; n++) {
    const page = doc.addPage(size);
    page.drawImage(image, { x: 0, y: 0, width: size[0], height: size[1] });
  }
  return doc.save();
}

async function pixelAt(png: Uint8Array, x: number, y: number): Promise<number[]> {
  const image = await loadImage(Buffer.from(png));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  return [...context.getImageData(x, y, 1, 1).data];
}

describe("renderPageToPng", () => {
  it("draws a page with no text layer as a non-empty PNG at the default width", async () => {
    const result = await renderPageToPng(await makeScanPdf(), 1);
    expect([...result.png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(result.png.byteLength).toBeGreaterThan(100);
    expect(result.page).toBe(1);
    expect(result.width).toBe(1600);
    expect(result.height).toBe(Math.floor((792 * 1600) / 612));
  });

  it("really draws the page: the dark block is dark and the rest is white", async () => {
    const result = await renderPageToPng(await makeScanPdf(), 1, { maxWidthPx: 400 });
    expect(result.width).toBe(400);
    const dark = await pixelAt(result.png, 50, 100);
    const light = await pixelAt(result.png, 350, 100);
    expect(dark[0]).toBeLessThan(40);
    expect(light[0]).toBeGreaterThan(215);
    expect(light[3]).toBe(255);
  });

  it("fills a blank page with opaque white, not transparent", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    const result = await renderPageToPng(await doc.save(), 1, { maxWidthPx: 200 });
    expect(await pixelAt(result.png, 10, 10)).toEqual([255, 255, 255, 255]);
  });

  it("renders the page that was asked for", async () => {
    const bytes = await makeScanPdf(3);
    const second = await renderPageToPng(bytes, 2, { maxWidthPx: 300 });
    expect(second.page).toBe(2);
  });

  it("keeps a very tall page within twice the width", async () => {
    const result = await renderPageToPng(await makeScanPdf(1, [100, 1000]), 1, { maxWidthPx: 500 });
    expect(result.height).toBe(1000);
    expect(result.width).toBe(100);
  });

  it("does not detach or change the caller's bytes", async () => {
    const bytes = await makeScanPdf();
    const before = bytes.byteLength;
    await renderPageToPng(bytes, 1, { maxWidthPx: 200 });
    expect(bytes.byteLength).toBe(before);
  });

  it.each([0, -1, 2, 1.5, Number.NaN])("refuses page number %s", async (n) => {
    const error = await renderPageToPng(await makeScanPdf(), n).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfReadError);
    expect(error).toMatchObject({ code: "page-not-found" });
  });

  it.each([50, 5000, 800.5])("refuses a width of %s", async (width) => {
    await expect(renderPageToPng(await makeScanPdf(), 1, { maxWidthPx: width })).rejects.toThrow(
      RangeError,
    );
  });

  it("refuses an empty file, a damaged file and an oversized one with typed errors", async () => {
    await expect(renderPageToPng(new Uint8Array(0), 1)).rejects.toMatchObject({ code: "empty" });
    await expect(renderPageToPng(new TextEncoder().encode("not a pdf"), 1)).rejects.toMatchObject({
      code: "corrupt",
    });
    const error = await renderPageToPng(await makeScanPdf(), 1, { maxBytes: 10 }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PdfLimitError);
    expect(error).toMatchObject({ limit: "bytes" });
  });

  it("refuses a file with too many pages", async () => {
    const error = await renderPageToPng(await makeScanPdf(3), 1, { maxPages: 2 }).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ limit: "pages" });
  });
});
