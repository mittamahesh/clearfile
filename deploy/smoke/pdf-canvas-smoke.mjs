// Proves, inside the finished image, that the two things most likely to break in a standalone build
// work: pdfjs-dist can open a PDF, and the native @napi-rs/canvas can draw a page as a PNG.
// Everything here is made up. Nothing is read from disk except the app's own packages.
//
//   node pdf-canvas-smoke.mjs /app/apps/web/.next/node_modules
//
// The packages are found the way the server finds them: by the folders Next writes into
// .next/node_modules for packages listed in serverExternalPackages.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const modulesDir = process.argv[2] ?? "/app/apps/web/.next/node_modules";
const find = (dir, prefix) => {
  const name = readdirSync(dir).find((entry) => entry.startsWith(prefix));
  if (!name) throw new Error(`${prefix}* is missing from ${dir}`);
  return join(dir, name);
};

// A one-page PDF built by hand: some text and a solid black box at x 50-250, y 600-700 (page 612x792).
function tinyPdf() {
  const content = "BT /F1 18 Tf 50 740 Td (Synthetic smoke test page) Tj ET\n50 600 200 100 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [];
  for (const [i, object] of objects.entries()) {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

function check(ok, message) {
  if (!ok) throw new Error(`FAIL: ${message}`);
  console.log(`ok: ${message}`);
}

const pdfjs = await import(
  pathToFileURL(join(find(modulesDir, "pdfjs-dist-"), "legacy/build/pdf.mjs")).href
);
const { createCanvas } = await import(
  pathToFileURL(join(find(join(modulesDir, "@napi-rs"), "canvas-"), "index.js")).href
);

const doc = await pdfjs.getDocument({
  data: tinyPdf(),
  useSystemFonts: false,
  disableFontFace: true,
  useWorkerFetch: false,
  useWasm: false,
  isEvalSupported: false,
}).promise;
check(doc.numPages === 1, "pdfjs-dist opened the PDF (1 page)");

const page = await doc.getPage(1);
const text = (await page.getTextContent()).items.map((item) => item.str).join(" ");
check(text.includes("Synthetic smoke test page"), "pdfjs-dist read the text of the page");

const viewport = page.getViewport({ scale: 1 });
const canvas = createCanvas(Math.floor(viewport.width), Math.floor(viewport.height));
const context = canvas.getContext("2d");
context.fillStyle = "#ffffff";
context.fillRect(0, 0, canvas.width, canvas.height);
await page.render({ canvas, canvasContext: context, viewport }).promise;
const png = canvas.toBuffer("image/png");
check(
  png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  `@napi-rs/canvas wrote a PNG (${png.length} bytes)`,
);
// The box is at the top-left origin: PDF y 600-700 is picture y 92-192. Sample its middle.
const inside = context.getImageData(150, 142, 1, 1).data;
const outside = context.getImageData(450, 400, 1, 1).data;
check(inside[0] < 40 && inside[1] < 40 && inside[2] < 40, "the black box was drawn on the page");
check(outside[0] > 240 && outside[1] > 240 && outside[2] > 240, "the rest of the page is white");
console.log("PDF and canvas smoke test passed");
