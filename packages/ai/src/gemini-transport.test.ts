import { describe, expect, it } from "vitest";
import {
  createGeminiTransport,
  DEFAULT_GEMINI_HARD_MODEL,
  DEFAULT_GEMINI_MODEL,
} from "./gemini-transport";
import type { ModelTransportError } from "./live-transport";
import type { ModelRequest } from "./types";

const KEY = "gemini-test-key-not-real";
const request: ModelRequest = {
  system: "be exact",
  messages: [
    { role: "user", content: "hello" },
    { role: "assistant", content: "hi" },
    { role: "user", content: "again" },
  ],
  temperature: 0,
  maxTokens: 50,
  output: "text",
  tier: "standard",
};

function fakeFetch(body: unknown, status = 200) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fn, seen };
}

const answer = (text: string, finishReason = "STOP") => ({
  candidates: [{ content: { parts: [{ text }] }, finishReason }],
  usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 4, thoughtsTokenCount: 6 },
});

describe("gemini transport", () => {
  it("sends the key in a header, never in the address, and parses the answer", async () => {
    const { fn, seen } = fakeFetch(answer("hello"));
    const transport = createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fn });
    const response = await transport.complete(request);
    expect(response).toEqual({ text: "hello", usage: { inputTokens: 11, outputTokens: 10 } });
    expect(seen[0]?.url).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
    );
    expect(seen[0]?.url).not.toContain(KEY);
    const headers = (seen[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe(KEY);
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.systemInstruction.parts[0].text).toBe("be exact");
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model", "user"]);
    expect(body.generationConfig).toEqual({ temperature: 0, maxOutputTokens: 50 });
  });

  it("asks for JSON when the request wants JSON, and honours model and address overrides", async () => {
    const { fn, seen } = fakeFetch(answer("{}"));
    const transport = createGeminiTransport({
      env: {
        GEMINI_API_KEY: KEY,
        GEMINI_MODEL_HARD: "custom-hard",
        GEMINI_BASE_URL: "https://proxy.invalid/",
      },
      fetch: fn,
    });
    await transport.complete({ ...request, output: "json", tier: "hard" });
    expect(seen[0]?.url).toBe("https://proxy.invalid/v1beta/models/custom-hard:generateContent");
    expect(JSON.parse(String(seen[0]?.init.body)).generationConfig.responseMimeType).toBe(
      "application/json",
    );
    expect(DEFAULT_GEMINI_HARD_MODEL).toBe("gemini-2.5-pro");
  });

  it("fails clearly, and no error ever contains the key", async () => {
    const noKey = createGeminiTransport({ env: {} });
    await expect(noKey.complete(request)).rejects.toThrow("GEMINI_API_KEY is not set");

    const denied = createGeminiTransport({
      env: { GEMINI_API_KEY: KEY },
      fetch: fakeFetch({ error: { message: `bad key ${KEY}` } }, 403).fn,
    });
    const failure = (await denied
      .complete(request)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(failure.status).toBe(403);
    expect(failure.message).not.toContain(KEY);

    const broken = createGeminiTransport({
      env: { GEMINI_API_KEY: KEY },
      fetch: (async () => {
        throw new Error(`network down for ${KEY}`);
      }) as unknown as typeof fetch,
    });
    const network = (await broken.complete(request).catch((e: unknown) => e)) as Error;
    expect(network.message).not.toContain(KEY);
  });

  it("never passes on a cut-off, empty or oddly shaped answer", async () => {
    const run = (body: unknown) =>
      createGeminiTransport({ env: { GEMINI_API_KEY: KEY }, fetch: fakeFetch(body).fn }).complete(
        request,
      );
    await expect(run(answer('{"a":', "MAX_TOKENS"))).rejects.toThrow("ran out of room");
    await expect(run({ candidates: [{ finishReason: "SAFETY" }] })).rejects.toThrow("no text");
    await expect(run({ nothing: true })).rejects.toThrow("unexpected shape");
    await expect(run("not json")).rejects.toThrow("unexpected shape");
    const noUsage = await run({ candidates: [{ content: { parts: [{ text: "x" }] } }] });
    expect(noUsage.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
  });
});
