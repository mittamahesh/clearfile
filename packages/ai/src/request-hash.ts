import { createHash } from "node:crypto";
import type { ModelRequest } from "./types";

/** JSON with sorted keys, so the same request always gives the same text. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * The request with every image's base64 data replaced by a digest of it, so the key stays short
 * and no picture is ever written into a log or an error. A request with plain string messages is
 * unchanged, so existing recorded answers keep their keys.
 */
function withImageDigests(request: ModelRequest): unknown {
  return {
    ...request,
    messages: request.messages.map((message) =>
      typeof message.content === "string"
        ? message
        : {
            ...message,
            content: message.content.map((part) =>
              part.type === "text"
                ? part
                : {
                    type: "image",
                    mediaType: part.mediaType,
                    sha256: createHash("sha256").update(part.data).digest("hex"),
                  },
            ),
          },
    ),
  };
}

/** A stable key for a request. Used to look recorded responses up. */
export function hashRequest(request: ModelRequest): string {
  return createHash("sha256")
    .update(stableStringify(withImageDigests(request)))
    .digest("hex")
    .slice(0, 32);
}
