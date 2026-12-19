// Makes the raster versions of the Clearfile mark from the same artwork as src/app/icon.svg:
//
//   src/app/apple-icon.png  180x180, a full-bleed square with no rounded corners (iOS rounds it)
//   src/app/favicon.ico     32x32 and 48x48 PNG frames, with the rounded tile
//
//   node apps/web/scripts/make-icons.mjs
//
// It works offline. It draws with @napi-rs/canvas (found through pnpm's store, so no extra
// dependency is added to the app) and writes the ICO container by hand. If you change the
// colours or shapes, change src/app/icon.svg and packages/ui/src/components/logo.tsx too:
// the script refuses to run when icon.svg does not use the colours below.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, "..", "src", "app");
const repoRoot = join(here, "..", "..", "..");

// pnpm keeps the package under node_modules/.pnpm, so resolve it from there.
const pnpmDir = join(repoRoot, "node_modules", ".pnpm");
const canvasDir = readdirSync(pnpmDir).find((name) => name.startsWith("@napi-rs+canvas@"));
if (!canvasDir) throw new Error("@napi-rs/canvas is not installed; run pnpm install first.");
const requireFromStore = createRequire(
  join(pnpmDir, canvasDir, "node_modules", "@napi-rs", "canvas", "package.json"),
);
const { createCanvas, Path2D } = requireFromStore("./index.js");

const COLOURS = {
  tile: "#CFC9FF",
  tileEdge: "#B4ABF5",
  letter: "#2A2370",
  page: "#5B4FD6",
  fold: "#A59CF0",
};

// The drawing lives in a 64x64 box, as in icon.svg.
const C_PATH = "M45 21.4A17 17 0 1 0 45 42.6";
const PAGE_PATH =
  "M29.5 24h7.5l4.5 4.5V40a2.5 2.5 0 0 1-2.5 2.5H29.5A2.5 2.5 0 0 1 27 40V26.5A2.5 2.5 0 0 1 29.5 24z";
const FOLD_PATH = "M37 24l4.5 4.5H37z";
const TILE_PATH =
  "M16 0H48A16 16 0 0 1 64 16V48A16 16 0 0 1 48 64H16A16 16 0 0 1 0 48V16A16 16 0 0 1 16 0z";
const EDGE_PATH =
  "M16 .5H48A15.5 15.5 0 0 1 63.5 16V48A15.5 15.5 0 0 1 48 63.5H16A15.5 15.5 0 0 1 .5 48V16A15.5 15.5 0 0 1 16 .5z";

const svg = readFileSync(join(appDir, "icon.svg"), "utf8").toLowerCase();
for (const colour of Object.values(COLOURS)) {
  if (!svg.includes(colour.toLowerCase())) {
    throw new Error(`icon.svg does not use ${colour}; keep it in step with this script.`);
  }
}

/** Draws the mark into a size x size PNG. `rounded` false gives a full-bleed square. */
function drawMark(size, rounded) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.scale(size / 64, size / 64);
  if (rounded) {
    ctx.fillStyle = COLOURS.tile;
    ctx.fill(new Path2D(TILE_PATH));
    ctx.strokeStyle = COLOURS.tileEdge;
    ctx.lineWidth = 1;
    ctx.stroke(new Path2D(EDGE_PATH));
  } else {
    ctx.fillStyle = COLOURS.tile;
    ctx.fillRect(0, 0, 64, 64);
  }
  ctx.strokeStyle = COLOURS.letter;
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  ctx.stroke(new Path2D(C_PATH));
  ctx.fillStyle = COLOURS.page;
  ctx.fill(new Path2D(PAGE_PATH));
  ctx.fillStyle = COLOURS.fold;
  ctx.fill(new Path2D(FOLD_PATH));
  return canvas.toBuffer("image/png");
}

/** An ICO file that holds one PNG per frame. */
function makeIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  const entries = [];
  let offset = 6 + 16 * frames.length;
  for (const { size, png } of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.png)]);
}

writeFileSync(join(appDir, "apple-icon.png"), drawMark(180, false));
writeFileSync(
  join(appDir, "favicon.ico"),
  makeIco([32, 48].map((size) => ({ size, png: drawMark(size, true) }))),
);
process.stdout.write("Wrote apple-icon.png and favicon.ico\n");
