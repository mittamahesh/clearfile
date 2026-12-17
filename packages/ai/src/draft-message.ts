import { z } from "zod";
import { parseModelJson } from "./json";
import type { ModelRequest, ModelTier, ModelTransport } from "./types";

export type DraftPurpose = "chase-document" | "request-information" | "status-update";

export type DraftContext = {
  fileId: string;
  purpose: DraftPurpose;
  tenantName: string;
  senderName: string;
  recipient: { name: string; email: string };
  /** Facts the code has already checked. The draft may use these and no other numbers. */
  facts: readonly string[];
  /** What to ask for or say, in plain words, written by code or a person. */
  ask: string;
};

/**
 * A message for a person to review. Its status is always "draft".
 * This package has no way to send it. Sending is a separate, approved step elsewhere.
 */
export type DraftMessage = {
  status: "draft";
  fileId: string;
  purpose: DraftPurpose;
  to: { name: string; email: string };
  subject: string;
  body: string;
  /** "model" if the model wrote it, "template" if the safe fallback was used. */
  source: "model" | "template";
  facts: string[];
  needsApproval: true;
};

const modelSchema = z.object({ subject: z.string().min(1), body: z.string().min(1) });

const SYSTEM = [
  "You write short, polite emails for a title company. A person will review and send them.",
  "Use only the facts you are given. Do not invent dates, amounts, account numbers or promises.",
  "Never include bank account or routing numbers. Do not mention that you are an AI.",
  'Answer with one JSON object and nothing else: {"subject": string, "body": string}.',
].join("\n");

export function buildDraftRequest(
  context: DraftContext,
  tier: ModelTier = "standard",
): ModelRequest {
  return {
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          `Company: ${context.tenantName}`,
          `Sender: ${context.senderName}`,
          `Recipient: ${context.recipient.name}`,
          `Purpose: ${context.purpose}`,
          `Ask: ${context.ask}`,
          "Facts:",
          ...context.facts.map((fact) => `- ${fact}`),
        ].join("\n"),
      },
    ],
    temperature: 0.3,
    maxTokens: 700,
    output: "json",
    tier,
  };
}

/** Every amount and every run of four or more digits in the text. */
function numbersIn(text: string): string[] {
  return (text.match(/\$\s?[\d,]+(?:\.\d+)?|\d{4,}/g) ?? []).map((n) => n.replace(/[$,\s]/g, ""));
}

/** A draft may not contain a number that is not in the facts, the ask, or the file context. */
function inventsNumbers(text: string, context: DraftContext): boolean {
  const allowed = numbersIn([...context.facts, context.ask].join("\n"));
  return numbersIn(text).some((number) => !allowed.some((known) => known.includes(number)));
}

function templateDraft(context: DraftContext): { subject: string; body: string } {
  return {
    subject: `Update needed for your file (${context.fileId})`,
    body: [
      `Hello ${context.recipient.name},`,
      "",
      context.ask,
      ...(context.facts.length > 0 ? ["", ...context.facts.map((fact) => `- ${fact}`)] : []),
      "",
      `Thank you,`,
      `${context.senderName}, ${context.tenantName}`,
    ].join("\n"),
  };
}

/**
 * Drafts a message with the model. Malformed output, a failed call, or any number the
 * facts do not contain makes it fall back to a plain template. Always returns a draft.
 */
export async function draftMessage(
  context: DraftContext,
  transport: ModelTransport,
  options: { tier?: ModelTier } = {},
): Promise<DraftMessage> {
  let written: { subject: string; body: string } | null = null;
  try {
    const response = await transport.complete(buildDraftRequest(context, options.tier));
    const json = parseModelJson(response.text);
    const parsed = json.ok ? modelSchema.safeParse(json.value) : null;
    if (
      parsed?.success &&
      !inventsNumbers(`${parsed.data.subject}\n${parsed.data.body}`, context)
    ) {
      written = parsed.data;
    }
  } catch {
    written = null;
  }
  const content = written ?? templateDraft(context);
  return {
    status: "draft",
    fileId: context.fileId,
    purpose: context.purpose,
    to: { ...context.recipient },
    subject: content.subject,
    body: content.body,
    source: written ? "model" : "template",
    facts: [...context.facts],
    needsApproval: true,
  };
}
