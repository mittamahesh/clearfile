import { z } from "zod";
import { type ImageLimits, imageProblem } from "./image-limits";
import { contentParts } from "./message-content";
import type { ModelMessage, ModelRequest, ModelResponse, ModelTier, ModelTransport } from "./types";

export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_HARD_MODEL = "claude-fable-5-2";
const DEFAULT_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_VERSION = "2023-06-01";

/** Thrown by the live transport. Messages never contain the key or the gateway address. */
export class ModelTransportError extends Error {
  readonly status: number | null;
  /** Why it failed, when that is known: no answer in time, an answer cut off, or a request too big. */
  readonly code: ModelFailureCode | null;
  constructor(message: string, status: number | null = null, code: ModelFailureCode | null = null) {
    super(message);
    this.name = "ModelTransportError";
    this.status = status;
    this.code = code;
  }
}

export type ModelFailureCode = "timeout" | "cut-off" | "too-long";

/** The code for a failed fetch: the time limit of this transport is the one thing worth naming. */
export function failureOfFetch(error: unknown): ModelTransportError {
  const timedOut = error instanceof Error && error.name === "TimeoutError";
  return new ModelTransportError(
    timedOut
      ? "The model did not answer in time."
      : "The model request failed before a response arrived.",
    null,
    timedOut ? "timeout" : null,
  );
}

/** A request the service says is too big is "too long"; any other failed status is a service error. */
export function failureOfStatus(label: string, status: number): ModelTransportError {
  return new ModelTransportError(
    `The model ${label} answered with status ${status}.`,
    status,
    status === 413 ? "too-long" : null,
  );
}

export type LiveTransportOptions = {
  /** Defaults to process.env. Injectable so tests never depend on the real environment. */
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Most images per request and most bytes per image. Over either, the request is refused. */
  imageLimits?: ImageLimits;
};

const responseSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

function modelFor(tier: ModelTier, env: Record<string, string | undefined>): string {
  return tier === "hard" ? env.AI_MODEL_HARD || DEFAULT_HARD_MODEL : env.AI_MODEL || DEFAULT_MODEL;
}

/** A plain string stays a plain string. Parts become Anthropic content blocks. */
function toApiMessage(message: ModelMessage) {
  if (typeof message.content === "string") return message;
  return {
    role: message.role,
    content: contentParts(message.content).map((part) =>
      part.type === "text"
        ? { type: "text", text: part.text }
        : {
            type: "image",
            source: { type: "base64", media_type: part.mediaType, data: part.data },
          },
    ),
  };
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
      const refusal = imageProblem(request, options.imageLimits);
      if (refusal) throw new ModelTransportError(refusal);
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
            messages: request.messages.map(toApiMessage),
          }),
        });
      } catch (error) {
        throw failureOfFetch(error);
      }
      if (!response.ok) throw failureOfStatus("gateway", response.status);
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
