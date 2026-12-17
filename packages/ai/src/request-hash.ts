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

/** A stable key for a request. Used to look recorded responses up. */
export function hashRequest(request: ModelRequest): string {
  return createHash("sha256").update(stableStringify(request)).digest("hex").slice(0, 32);
}
