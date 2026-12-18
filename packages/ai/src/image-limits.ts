import { contentParts } from "./message-content";
import type { ModelRequest } from "./types";

/** At most this many images in one request unless the transport is given another limit. */
export const DEFAULT_MAX_IMAGES_PER_REQUEST = 20;
/** At most this many bytes in one image (after decoding) unless the transport is given another limit. */
export const DEFAULT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageLimits = { maxImages?: number; maxImageBytes?: number };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const MEDIA_TYPES: readonly string[] = ["image/png", "image/jpeg"];

/** The size of the picture once decoded from base64 text. */
function decodedBytes(data: string): number {
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.floor((data.length * 3) / 4) - padding;
}

/**
 * Checks the images in a request before anything is sent. Returns a plain-English reason to
 * refuse, or null when the request is fine. The reason never contains image data.
 */
export function imageProblem(request: ModelRequest, limits: ImageLimits = {}): string | null {
  const maxImages = limits.maxImages ?? DEFAULT_MAX_IMAGES_PER_REQUEST;
  const maxBytes = limits.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES;
  let count = 0;
  for (const message of request.messages) {
    for (const part of contentParts(message.content)) {
      if (part.type !== "image") continue;
      count += 1;
      if (message.role !== "user") return "Images are only allowed in user messages.";
      if (!MEDIA_TYPES.includes(part.mediaType)) {
        return "An image in the request is not a PNG or JPEG picture.";
      }
      if (!BASE64.test(part.data)) return `Image ${count} in the request is not valid base64.`;
      const bytes = decodedBytes(part.data);
      if (bytes > maxBytes) {
        return `Image ${count} is ${bytes} bytes, which is over the limit of ${maxBytes}. It was not sent.`;
      }
    }
  }
  if (count > maxImages) {
    return `The request has ${count} images, which is over the limit of ${maxImages}. It was not sent.`;
  }
  return null;
}
