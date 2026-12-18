import type { ContentPart, ModelMessage } from "./types";

/** A message's content as a list of parts. A plain string is one text part. */
export function contentParts(content: ModelMessage["content"]): readonly ContentPart[] {
  return typeof content === "string" ? [{ type: "text", text: content }] : content;
}

/** The text of a message with every image shown as "[image]". Safe for logs and error messages. */
export function contentText(content: ModelMessage["content"]): string {
  if (typeof content === "string") return content;
  return content.map((part) => (part.type === "text" ? part.text : "[image]")).join("\n");
}
