import { z } from "zod";
import type { ModelRequest, ModelResponse, ModelTier, ModelTransport } from "./types";

export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_HARD_MODEL = "claude-fable-5-2";
const DEFAULT_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_VERSION = "2023-06-01";

/** Thrown by the live transport. Messages never contain the key or the gateway address. */
export class ModelTransportError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ModelTransportError";
    this.status = status;
  }
}

export type LiveTransportOptions = {
  /** Defaults to process.env. Injectable so tests never depend on the real environment. */
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const responseSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

function modelFor(tier: ModelTier, env: Record<string, string | undefined>): string {
  return tier === "hard" ? env.AI_MODEL_HARD || DEFAULT_HARD_MODEL : env.AI_MODEL || DEFAULT_MODEL;
}

function messagesUrl(env: Record<string, string | undefined>): string {
  const base = (env.AI_BASE_URL || env.ANTHROPIC_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  return base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
}

/**
 * The only place that reads MODELGATE_API_KEY and the gateway address.
 * Speaks the Anthropic Messages API. The key goes in `x-api-key`, or in an
 * `Authorization: Bearer` header when AI_AUTH_HEADER=bearer.
 */
export function createLiveTransport(options: LiveTransportOptions = {}): ModelTransport {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;
  return {
    async complete(request: ModelRequest): Promise<ModelResponse> {
      const env = options.env ?? process.env;
      const key = env.MODELGATE_API_KEY;
      if (!key) throw new ModelTransportError("MODELGATE_API_KEY is not set.");
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "anthropic-version": ANTHROPIC_VERSION,
      };
      if (env.AI_AUTH_HEADER === "bearer") headers.authorization = `Bearer ${key}`;
      else headers["x-api-key"] = key;

      let response: Response;
      try {
        response = await doFetch(messagesUrl(env), {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            model: modelFor(request.tier, env),
            max_tokens: request.maxTokens,
            temperature: request.temperature,
            system: request.system,
            messages: request.messages,
          }),
        });
      } catch {
        throw new ModelTransportError("The model request failed before a response arrived.");
      }
      if (!response.ok) {
        throw new ModelTransportError(
          `The model gateway answered with status ${response.status}.`,
          response.status,
        );
      }
      const parsed = responseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success)
        throw new ModelTransportError("The model response had an unexpected shape.");
      const text = parsed.data.content
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("");
      return {
        text,
        usage: {
          inputTokens: parsed.data.usage.input_tokens,
          outputTokens: parsed.data.usage.output_tokens,
        },
      };
    },
  };
}
