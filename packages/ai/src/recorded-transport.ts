import { contentText } from "./message-content";
import { hashRequest } from "./request-hash";
import type { ModelRequest, ModelResponse, ModelTransport } from "./types";

export class RecordedResponseMissingError extends Error {
  readonly requestHash: string;
  constructor(requestHash: string, preview: string) {
    super(`No recorded response for request ${requestHash} (${preview}).`);
    this.name = "RecordedResponseMissingError";
    this.requestHash = requestHash;
  }
}

const ZERO_USAGE = { inputTokens: 0, outputTokens: 0 };

/** Replays canned responses keyed by a hash of the request. Never touches the network. */
export class RecordedTransport implements ModelTransport {
  readonly calls: ModelRequest[] = [];
  private readonly responses = new Map<string, ModelResponse>();

  constructor(initial: Record<string, ModelResponse | string> = {}) {
    for (const [key, response] of Object.entries(initial))
      this.responses.set(key, normalise(response));
  }

  /** Stores a response for a request and returns the key it was stored under. */
  record(request: ModelRequest, response: ModelResponse | string): string {
    const key = hashRequest(request);
    this.responses.set(key, normalise(response));
    return key;
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.calls.push(request);
    const key = hashRequest(request);
    const found = this.responses.get(key);
    if (!found) {
      const last = request.messages.at(-1);
      const preview = last ? contentText(last.content).slice(0, 60).replace(/\s+/g, " ") : "";
      throw new RecordedResponseMissingError(key, preview);
    }
    return found;
  }
}

function normalise(response: ModelResponse | string): ModelResponse {
  return typeof response === "string" ? { text: response, usage: ZERO_USAGE } : response;
}
