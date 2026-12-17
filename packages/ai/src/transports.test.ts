import { describe, expect, it } from "vitest";
import {
  createLiveTransport,
  DEFAULT_HARD_MODEL,
  DEFAULT_MODEL,
  type ModelTransportError,
} from "./live-transport";
import { RecordedResponseMissingError, RecordedTransport } from "./recorded-transport";
import { hashRequest, stableStringify } from "./request-hash";
import type { ModelRequest } from "./types";

const request: ModelRequest = {
  system: "s",
  messages: [{ role: "user", content: "hello" }],
  temperature: 0,
  maxTokens: 10,
  output: "text",
  tier: "standard",
};

describe("request hashing", () => {
  it("is stable under key order and changes with content", () => {
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe(
      '{"a":[2,{"d":1}],"b":1}',
    );
    expect(hashRequest(request)).toBe(hashRequest({ ...request }));
    expect(hashRequest(request)).not.toBe(hashRequest({ ...request, temperature: 0.1 }));
    expect(hashRequest(request)).toHaveLength(32);
  });
});

describe("RecordedTransport", () => {
  it("replays a recorded response and logs calls", async () => {
    const transport = new RecordedTransport();
    transport.record(request, "hi");
    const response = await transport.complete(request);
    expect(response.text).toBe("hi");
    expect(response.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(transport.calls).toHaveLength(1);
  });

  it("accepts an initial map keyed by hash", async () => {
    const transport = new RecordedTransport({
      [hashRequest(request)]: { text: "x", usage: { inputTokens: 1, outputTokens: 2 } },
    });
    expect((await transport.complete(request)).usage.outputTokens).toBe(2);
  });

  it("throws a clear error when a response is missing", async () => {
    const transport = new RecordedTransport();
    const failure = await transport.complete(request).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RecordedResponseMissingError);
    expect((failure as RecordedResponseMissingError).message).toContain("No recorded response");
    expect((failure as RecordedResponseMissingError).requestHash).toBe(hashRequest(request));
  });
});

const KEY = "test-key-not-real";
const BASE = "https://gateway.invalid";

function fakeFetch(body: unknown, init: { status?: number } = {}) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, options: RequestInit) => {
    seen.push({ url, init: options });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status: init.status ?? 200,
    });
  }) as unknown as typeof fetch;
  return { fn, seen };
}

const okBody = {
  content: [{ type: "text", text: "he" }, { type: "tool_use" }, { type: "text", text: "llo" }],
  usage: { input_tokens: 7, output_tokens: 3 },
};

describe("live transport", () => {
  it("sends an Anthropic Messages request and parses the answer", async () => {
    const { fn, seen } = fakeFetch(okBody);
    const transport = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY, AI_BASE_URL: `${BASE}/` },
      fetch: fn,
    });
    const response = await transport.complete(request);
    expect(response).toEqual({ text: "hello", usage: { inputTokens: 7, outputTokens: 3 } });
    expect(seen[0]?.url).toBe(`${BASE}/v1/messages`);
    const headers = seen[0]?.init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe(KEY);
    expect(headers["anthropic-version"]).toBeDefined();
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.model).toBe(DEFAULT_MODEL);
    expect(body.max_tokens).toBe(10);
  });

  it("falls back to ANTHROPIC_BASE_URL, honours a /v1 suffix and the hard model", async () => {
    const { fn, seen } = fakeFetch(okBody);
    const transport = createLiveTransport({
      env: {
        MODELGATE_API_KEY: KEY,
        ANTHROPIC_BASE_URL: `${BASE}/v1`,
        AI_MODEL_HARD: "custom-hard",
      },
      fetch: fn,
    });
    await transport.complete({ ...request, tier: "hard" });
    expect(seen[0]?.url).toBe(`${BASE}/v1/messages`);
    expect(JSON.parse(String(seen[0]?.init.body)).model).toBe("custom-hard");
    expect(DEFAULT_HARD_MODEL).toBe("claude-fable-5-2");
  });

  it("uses model and bearer overrides from the environment", async () => {
    const { fn, seen } = fakeFetch(okBody);
    const transport = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY, AI_MODEL: "custom-std", AI_AUTH_HEADER: "bearer" },
      fetch: fn,
    });
    await transport.complete(request);
    const headers = seen[0]?.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    expect(headers["x-api-key"]).toBeUndefined();
    expect(seen[0]?.url.startsWith("https://api.anthropic.com/")).toBe(true);
    expect(JSON.parse(String(seen[0]?.init.body)).model).toBe("custom-std");
  });

  it("fails clearly without a key, and without leaking secrets in any error", async () => {
    const noKey = createLiveTransport({ env: {} });
    await expect(noKey.complete(request)).rejects.toThrow("MODELGATE_API_KEY is not set");

    const denied = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY, AI_BASE_URL: BASE },
      fetch: fakeFetch({ error: "x" }, { status: 401 }).fn,
    });
    const error = (await denied.complete(request).catch((e: unknown) => e)) as ModelTransportError;
    expect(error.status).toBe(401);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain(BASE);

    const broken = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY, AI_BASE_URL: BASE },
      fetch: (async () => {
        throw new Error(`connect failed to ${BASE} with ${KEY}`);
      }) as unknown as typeof fetch,
    });
    const network = (await broken
      .complete(request)
      .catch((e: unknown) => e)) as ModelTransportError;
    expect(network.message).not.toContain(KEY);
    expect(network.message).not.toContain(BASE);
  });

  it("rejects an answer with an unexpected shape", async () => {
    const odd = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY },
      fetch: fakeFetch({ nope: true }).fn,
    });
    await expect(odd.complete(request)).rejects.toThrow("unexpected shape");
    const notJson = createLiveTransport({
      env: { MODELGATE_API_KEY: KEY },
      fetch: fakeFetch("<html>").fn,
    });
    await expect(notJson.complete(request)).rejects.toThrow("unexpected shape");
  });

  it("reads process.env when no env is given", async () => {
    const transport = createLiveTransport({ fetch: fakeFetch(okBody).fn });
    const previous = process.env.MODELGATE_API_KEY;
    process.env.MODELGATE_API_KEY = KEY;
    try {
      expect((await transport.complete(request)).text).toBe("hello");
    } finally {
      if (previous === undefined) delete process.env.MODELGATE_API_KEY;
      else process.env.MODELGATE_API_KEY = previous;
    }
  });
});
