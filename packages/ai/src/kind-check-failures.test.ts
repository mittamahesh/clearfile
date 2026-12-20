import { describe, expect, it } from "vitest";
import { documentOf, mixedBundlePages } from "./bundle-support";
import {
  buildKindRequest,
  classifyDocumentKind,
  KIND_MAX_CHARS,
  renderForKind,
} from "./classify-document-kind";
import { createGeminiTransport } from "./gemini-transport";
import { createLiveTransport } from "./live-transport";

const KEY = "gemini-test-key-not-real";

/**
 * A stand-in for a Gemini model that thinks before it answers. Thinking tokens are spent out of
 * the same budget as the answer, and a longer prompt makes it think longer, so a small budget runs
 * out on a long document. This is a simulation of how the service counts, not a recording of it.
 */
function thinkingGemini(answer: string) {
  const seen: { maxOutputTokens: number; chars: number }[] = [];
  const fn = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const chars = JSON.stringify(body.contents).length;
    const thoughts = 120 + Math.floor(chars / 25);
    const budget = body.generationConfig.maxOutputTokens as number;
    seen.push({ maxOutputTokens: budget, chars });
    const cut = thoughts + 20 > budget;
    return new Response(
      JSON.stringify({
        candidates: [
          cut
            ? { content: { parts: [] }, finishReason: "MAX_TOKENS" }
            : { content: { parts: [{ text: answer }] }, finishReason: "STOP" },
        ],
        usageMetadata: { promptTokenCount: chars / 4, thoughtsTokenCount: thoughts },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { fn, seen };
}

const bundle = documentOf(mixedBundlePages());
const ANSWER = JSON.stringify({ kind: "other", description: "several documents" });

describe("the kind check on a 13-page mixed bundle", () => {
  it("has 13 pages and reaches the model with room to answer", async () => {
    expect(bundle.pages).toHaveLength(13);
    const { fn, seen } = thinkingGemini(ANSWER);
    const transport = createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fn });
    const check = await classifyDocumentKind(bundle, transport);
    expect(check).toMatchObject({ ok: true, kind: "other" });
    expect(seen[0]?.maxOutputTokens).toBeGreaterThanOrEqual(1000);
  });

  it("would have been cut off by the old 200-token answer budget, and says so", async () => {
    const { fn } = thinkingGemini(ANSWER);
    const transport = createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fn });
    const old = { ...buildKindRequest(bundle), maxTokens: 200 };
    await expect(transport.complete(old)).rejects.toMatchObject({ code: "cut-off" });
    const cutOff = await classifyDocumentKind(bundle, {
      complete: (request) => transport.complete({ ...request, maxTokens: 200 }),
    });
    expect(cutOff).toMatchObject({ ok: false, failure: "cut-off" });
  });
});

describe("what a failed kind check says happened", () => {
  const gemini = (fetchFn: typeof fetch) =>
    createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fetchFn });
  const reply = (status: number, body: unknown = {}) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("is too long when the service says the request is too big", async () => {
    expect(await classifyDocumentKind(bundle, gemini(reply(413)))).toMatchObject({
      ok: false,
      failure: "too-long",
    });
  });

  it("is timed out when the service did not answer in time", async () => {
    const slow = (async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as unknown as typeof fetch;
    expect(await classifyDocumentKind(bundle, gemini(slow))).toMatchObject({
      ok: false,
      failure: "timed-out",
    });
  });

  it("is a service error for a refused connection or a failed status", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await classifyDocumentKind(bundle, gemini(down))).toMatchObject({ failure: "service" });
    expect(await classifyDocumentKind(bundle, gemini(reply(500)))).toMatchObject({
      failure: "service",
    });
    const live = createLiveTransport({ env: { MODELGATE_API_KEY: "k" }, fetch: reply(413) });
    expect(await classifyDocumentKind(bundle, live)).toMatchObject({ failure: "too-long" });
  });

  it("is not understood when the answer is not the expected object", async () => {
    const { fn } = thinkingGemini("I think this is several documents.");
    const check = await classifyDocumentKind(bundle, gemini(fn));
    expect(check).toMatchObject({ ok: false, failure: "not-understood" });
  });
});

describe("what the kind check reads of a long document", () => {
  it("reads only the start of each page and never more than the cap", () => {
    const long = documentOf(
      Array.from({ length: 60 }, (_, page) =>
        Array.from(
          { length: 100 },
          (_, line) => `Page ${page + 1} line ${line} ${"x".repeat(300)}`,
        ),
      ),
    );
    const text = renderForKind(long);
    expect(text.length).toBeLessThanOrEqual(KIND_MAX_CHARS + 200);
    expect(text).toContain("=== Page 1 ===");
    expect(text).not.toContain("line 40 ");
    expect(text).not.toContain("x".repeat(201));
    expect(text).toMatch(/Pages \d+ to 60 are not shown/);
  });

  it("shows a short document whole", () => {
    expect(renderForKind(documentOf([["a"], ["b"]]))).toBe(
      "=== Page 1 ===\na\n\n=== Page 2 ===\nb",
    );
  });
});
