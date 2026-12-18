import { z } from "zod";
import { type ImageLimits, imageProblem } from "./image-limits";
import { ModelTransportError } from "./live-transport";
import { contentParts } from "./message-content";
import type { ModelRequest, ModelResponse, ModelTier, ModelTransport } from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const DEFAULT_GEMINI_HARD_MODEL = "gemini-2.5-pro";
const DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

export type GeminiTransportOptions = {
  /** Defaults to process.env. Injectable so tests never depend on the real environment. */
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Most images per request and most bytes per image. Over either, the request is refused. */
  imageLimits?: ImageLimits;
};

const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }).optional(),
        finishReason: z.string().optional(),
      }),
    )
    .min(1),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
    })
    .optional(),
});

function modelFor(tier: ModelTier, env: Record<string, string | undefined>): string {
  return tier === "hard"
    ? env.GEMINI_MODEL_HARD || DEFAULT_GEMINI_HARD_MODEL
    : env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
}

/**
 * Talks to Google's Gemini API directly. The key goes in the `x-goog-api-key` header and never
 * in the address, so it cannot end up in a log of requested URLs. The only place that reads
 * GEMINI_API_KEY. Errors never contain the key.
 */
export function createGeminiTransport(options: GeminiTransportOptions = {}): ModelTransport {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 90_000;
  return {
    async complete(request: ModelRequest): Promise<ModelResponse> {
      const env = options.env ?? process.env;
      const key = env.GEMINI_API_KEY;
      if (!key) throw new ModelTransportError("GEMINI_API_KEY is not set.");
      const refusal = imageProblem(request, options.imageLimits);
      if (refusal) throw new ModelTransportError(refusal);
      const base = (env.GEMINI_BASE_URL || DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, "");
      const url = `${base}/v1beta/models/${encodeURIComponent(modelFor(request.tier, env))}:generateContent`;
      const generationConfig: Record<string, unknown> = {
        temperature: request.temperature,
        maxOutputTokens: request.maxTokens,
      };
      if (request.output === "json") generationConfig.responseMimeType = "application/json";

      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.system }] },
            contents: request.messages.map((message) => ({
              role: message.role === "assistant" ? "model" : "user",
              parts: contentParts(message.content).map((part) =>
                part.type === "text"
                  ? { text: part.text }
                  : { inlineData: { mimeType: part.mediaType, data: part.data } },
              ),
            })),
            generationConfig,
          }),
        });
      } catch {
        throw new ModelTransportError("The model request failed before a response arrived.");
      }
      if (!response.ok) {
        throw new ModelTransportError(
          `The model service answered with status ${response.status}.`,
          response.status,
        );
      }
      const parsed = responseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success)
        throw new ModelTransportError("The model response had an unexpected shape.");
      const candidate = parsed.data.candidates[0];
      const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("");
      // A cut-off answer is never passed on: half a JSON object must not look like a read.
      if (candidate?.finishReason === "MAX_TOKENS") {
        throw new ModelTransportError("The model ran out of room before it finished its answer.");
      }
      if (text === "") throw new ModelTransportError("The model returned no text.");
      const usage = parsed.data.usageMetadata;
      return {
        text,
        usage: {
          inputTokens: usage?.promptTokenCount ?? 0,
          outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
        },
      };
    },
  };
}
