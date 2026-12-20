import { createCanvas, loadImage } from "@napi-rs/canvas";
import { type RenderOptions, renderPageToPng } from "./render-page";

/** Any pixel darker than this (of 255, in every colour) means something is drawn on the page. */
const INK_BELOW = 245;
/** A small picture is enough to see whether anything is drawn. */
const LOOK_WIDTH_PX = 100;

/**
 * The pages (from 1) that show nothing at all: drawn small, every pixel is white or nearly so. A
 * page with no text layer is either a scan or empty, and only a picture can tell them apart. A page
 * that cannot be drawn is not called blank. The same limits as renderPageToPng apply.
 */
export async function blankPages(
  bytes: Uint8Array,
  pages: readonly number[],
  options: Omit<RenderOptions, "maxWidthPx"> = {},
): Promise<number[]> {
  const blank: number[] = [];
  for (const page of pages) {
    const drawn = await renderPageToPng(bytes, page, { ...options, maxWidthPx: LOOK_WIDTH_PX });
    const image = await loadImage(Buffer.from(drawn.png));
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    // Every channel counts (alpha is always 255 here), so any dark or coloured pixel is ink.
    const inked = pixels.some((value) => value < INK_BELOW);
    if (!inked) blank.push(page);
  }
  return blank;
}
