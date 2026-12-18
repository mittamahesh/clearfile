import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createGeminiTransport } from "./gemini-transport";
import {
  DEFAULT_MAX_IMAGE_BYTES,
  DEFAULT_MAX_IMAGES_PER_REQUEST,
  imageProblem,
} from "./image-limits";
import { createLiveTransport, type ModelTransportError } from "./live-transport";
import { contentParts, contentText } from "./message-content";
import { RecordedResponseMissingError, RecordedTransport } from "./recorded-transport";
import { hashRequest, stableStringify } from "./request-hash";
import type { ContentPart, ModelMessage, ModelRequest } from "./types";

// Fake picture data: base64 of a few synthetic bytes. No real image is needed to test the plumbing.
const PIXELS = Buffer.from("synthetic-picture-bytes-0123456789").toString("base64");
const OTHER_PIXELS = Buffer.from("synthetic-picture-bytes-9876543210").toString("base64");
const KEY = "test-key-not-real";

function withContent(content: ModelMessage["content"], role: ModelMessage["role"] = "user") {
  const request: ModelRequest = {
    system: "s",
    messages: [{ role, content }],
    temperature: 0,
    maxTokens: 10,
    output: "text",
    tier: "standard",
  };
  return request;
}

const image = (
  data = PIXELS,
  mediaType: "image/png" | "image/jpeg" = "image/png",
): ContentPart => ({
  type: "image",
  mediaType,
  data,
});

const pictureRequest = withContent([{ type: "text", text: "Transcribe page 1." }, image()]);

function fakeFetch(body: unknown, status = 200) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fn, seen };
}

const anthropicAnswer = {
  content: [{ type: "text", text: "ok" }],
  usage: { input_tokens: 1, output_tokens: 1 },
};
const geminiAnswer = {
  candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }],
};

describe("message content helpers", () => {
  it("treats a string as one text part and shows images as a placeholder", () => {
    expect(contentParts("hi")).toEqual([{ type: "text", text: "hi" }]);
    expect(contentParts([image()])).toEqual([image()]);
    expect(contentText("hi")).toBe("hi");
    expect(contentText([{ type: "text", text: "a" }, image()])).toBe("a\n[image]");
    expect(contentText([image()])).not.toContain(PIXELS);
  });
});

describe("live transport with images", () => {
  it("sends images as Anthropic base64 source blocks and leaves string messages alone", async () => {
    const { fn, seen } = fakeFetch(anthropicAnswer);
    const transport = createLiveTransport({ env: { MODELGATE_API_KEY: KEY }, fetch: fn });
    const request = {
      ...pictureRequest,
      messages: [
        { role: "user", content: "plain" },
        ...pictureRequest.messages,
      ] satisfies ModelMessage[],
    };
    await transport.complete(request);
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.messages[0]).toEqual({ role: "user", content: "plain" });
    expect(body.messages[1]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "Transcribe page 1." },
        { type: "image", source: { type: "base64", media_type: "image/png", data: PIXELS } },
      ],
    });
  });

  it("sends a jpeg with its own media type", async () => {
    const { fn, seen } = fakeFetch(anthropicAnswer);
    const transport = createLiveTransport({ env: { MODELGATE_API_KEY: KEY }, fetch: fn });
    await transport.complete(withContent([image(PIXELS, "image/jpeg")]));
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.messages[0].content[0].source.media_type).toBe("image/jpeg");
  });

  it("refuses too many images, and nothing is sent", async () => {
    const { fn, seen } = fakeFetch(anthropicAnswer);
    const transport = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY },
      fetch: fn,
      imageLimits: { maxImages: 2 },
    });
    const error = (await transport
      .complete(withContent([image(), image(), image()]))
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(error.name).toBe("ModelTransportError");
    expect(error.message).toBe(
      "The request has 3 images, which is over the limit of 2. It was not sent.",
    );
    expect(seen).toHaveLength(0);
  });

  it("refuses an image over the byte limit without putting the picture in the error", async () => {
    const { fn, seen } = fakeFetch(anthropicAnswer);
    const transport = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY },
      fetch: fn,
      imageLimits: { maxImageBytes: 10 },
    });
    const error = (await transport
      .complete(pictureRequest)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(error.message).toMatch(/Image 1 is \d+ bytes, which is over the limit of 10/);
    expect(error.message).not.toContain(PIXELS);
    expect(error.message).not.toContain(KEY);
    expect(seen).toHaveLength(0);
  });

  it("keeps image data and the key out of an error from the gateway", async () => {
    const { fn } = fakeFetch({ error: { message: `${KEY} ${PIXELS}` } }, 400);
    const transport = createLiveTransport({ env: { MODELGATE_API_KEY: KEY }, fetch: fn });
    const error = (await transport
      .complete(pictureRequest)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(error.message).toBe("The model gateway answered with status 400.");
  });
});

describe("gemini transport with images", () => {
  it("sends images as inlineData and text as text parts", async () => {
    const { fn, seen } = fakeFetch(geminiAnswer);
    const transport = createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fn });
    await transport.complete({
      ...pictureRequest,
      messages: [{ role: "user", content: "plain" }, ...pictureRequest.messages],
    });
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.contents[0]).toEqual({ role: "user", parts: [{ text: "plain" }] });
    expect(body.contents[1]).toEqual({
      role: "user",
      parts: [
        { text: "Transcribe page 1." },
        { inlineData: { mimeType: "image/png", data: PIXELS } },
      ],
    });
  });

  it("refuses too many or too large images with clear errors and sends nothing", async () => {
    const { fn, seen } = fakeFetch(geminiAnswer);
    const transport = createGeminiTransport({
      env: { GEMINI_API_KEY: KEY },
      fetch: fn,
      imageLimits: { maxImages: 1, maxImageBytes: 10 },
    });
    const many = (await transport
      .complete(withContent([image(), image()]))
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(many.message).toContain("over the limit of 1");
    const big = (await transport
      .complete(pictureRequest)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(big.message).toContain("over the limit of 10");
    expect(big.message).not.toContain(PIXELS);
    expect(seen).toHaveLength(0);
  });

  it("keeps image data and the key out of a failed call", async () => {
    const { fn } = fakeFetch({ error: `${KEY} ${PIXELS}` }, 500);
    const transport = createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fn });
    const error = (await transport
      .complete(pictureRequest)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(error.message).toBe("The model service answered with status 500.");
  });
});

describe("image limits", () => {
  it("accepts a request with no images, a plain string and a normal picture", () => {
    expect(imageProblem(withContent("plain"))).toBeNull();
    expect(imageProblem(pictureRequest)).toBeNull();
    expect(DEFAULT_MAX_IMAGES_PER_REQUEST).toBe(20);
    expect(DEFAULT_MAX_IMAGE_BYTES).toBe(5 * 1024 * 1024);
  });

  it("measures the decoded size, including padding", () => {
    const bytes = Buffer.alloc(100, 1);
    const data = bytes.toString("base64");
    expect(imageProblem(withContent([image(data)]), { maxImageBytes: 100 })).toBeNull();
    expect(imageProblem(withContent([image(data)]), { maxImageBytes: 99 })).toMatch(
      /Image 1 is 100 bytes/,
    );
    const one = Buffer.alloc(101, 1).toString("base64");
    expect(one.endsWith("=")).toBe(true);
    expect(imageProblem(withContent([image(one)]), { maxImageBytes: 100 })).toMatch(/101 bytes/);
  });

  it("uses the default limits", () => {
    const twentyOne = Array.from({ length: 21 }, () => image());
    expect(imageProblem(withContent(twentyOne))).toMatch(
      /21 images, which is over the limit of 20/,
    );
    const huge = Buffer.alloc(DEFAULT_MAX_IMAGE_BYTES + 1).toString("base64");
    expect(imageProblem(withContent([image(huge)]))).toMatch(/over the limit of 5242880/);
  });

  it("refuses data that is not base64, an empty picture and an unknown media type", () => {
    expect(imageProblem(withContent([image("not base64 !!")]))).toBe(
      "Image 1 in the request is not valid base64.",
    );
    expect(imageProblem(withContent([image("")]))).toMatch(/not valid base64/);
    const gif = { type: "image", mediaType: "image/gif", data: PIXELS } as unknown as ContentPart;
    expect(imageProblem(withContent([gif]))).toBe(
      "An image in the request is not a PNG or JPEG picture.",
    );
  });

  it("allows images only in user messages", () => {
    expect(imageProblem(withContent([image()], "assistant"))).toBe(
      "Images are only allowed in user messages.",
    );
  });
});

describe("request hashing with images", () => {
  it("never changes for plain string messages", () => {
    const plain = withContent("hello");
    const before = createHash("sha256").update(stableStringify(plain)).digest("hex").slice(0, 32);
    expect(hashRequest(plain)).toBe(before);
  });

  it("is stable for the same picture and changes when one byte of the picture changes", () => {
    const again = withContent([{ type: "text", text: "Transcribe page 1." }, image()]);
    expect(hashRequest(pictureRequest)).toBe(hashRequest(again));
    const other = withContent([{ type: "text", text: "Transcribe page 1." }, image(OTHER_PIXELS)]);
    expect(hashRequest(pictureRequest)).not.toBe(hashRequest(other));
    const jpeg = withContent([
      { type: "text", text: "Transcribe page 1." },
      image(PIXELS, "image/jpeg"),
    ]);
    expect(hashRequest(pictureRequest)).not.toBe(hashRequest(jpeg));
  });

  it("differs from a plain string and does not depend on the picture's base64 text being logged", () => {
    expect(hashRequest(withContent("Transcribe page 1."))).not.toBe(hashRequest(pictureRequest));
    expect(hashRequest(pictureRequest)).toHaveLength(32);
  });
});

describe("RecordedTransport with images", () => {
  it("replays an answer for a request that carries a picture", async () => {
    const transport = new RecordedTransport();
    transport.record(pictureRequest, "recorded");
    expect((await transport.complete(pictureRequest)).text).toBe("recorded");
  });

  it("keeps the picture out of the error when an answer is missing", async () => {
    const transport = new RecordedTransport();
    const error = (await transport
      .complete(pictureRequest)
      .catch((e: unknown) => e)) as RecordedResponseMissingError;
    expect(error).toBeInstanceOf(RecordedResponseMissingError);
    expect(error.message).toContain("Transcribe page 1.");
    expect(error.message).toContain("[image]");
    expect(error.message).not.toContain(PIXELS);
  });

  it("copes with a request that has no messages", async () => {
    const transport = new RecordedTransport();
    const error = (await transport
      .complete({ ...pictureRequest, messages: [] })
      .catch((e: unknown) => e)) as RecordedResponseMissingError;
    expect(error).toBeInstanceOf(RecordedResponseMissingError);
  });
});
