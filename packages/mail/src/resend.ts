import { hasControlCharacter } from "./recipient";
import type { MailMessage, MailProvider, MailResult } from "./types";

export const RESEND_URL = "https://api.resend.com";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface ResendOptions {
  /** The provider's API key. Held here only; never put in a result or a message. */
  apiKey: string;
  /** For tests: another address (a fake server on this machine). Defaults to the real API. */
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** At most this much of a provider's own words is kept, on one line. */
function brief(value: unknown): string {
  if (typeof value !== "string") return "";
  const oneLine = [...value].map((char) => (hasControlCharacter(char) ? " " : char)).join("");
  return oneLine.trim().slice(0, 200);
}

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await response.json();
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Resend over plain `fetch`: no SDK. POST /emails with a Bearer key. */
export function createResendProvider(options: ResendOptions): MailProvider {
  const doFetch = options.fetch ?? fetch;
  const url = `${(options.baseUrl ?? RESEND_URL).replace(/\/+$/, "")}/emails`;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    name: "resend",
    async send(message: MailMessage): Promise<MailResult> {
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          // Never follow a redirect: the key would go with it.
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            authorization: `Bearer ${options.apiKey}`,
            "content-type": "application/json",
            "idempotency-key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.replyTo === undefined ? {} : { reply_to: message.replyTo }),
          }),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        return {
          status: "unknown",
          reason: timedOut
            ? "The mail provider did not answer in time."
            : "The mail provider could not be reached.",
        };
      }
      const body = await bodyOf(response);
      if (response.ok) {
        const id = body.id;
        return typeof id === "string" && id !== ""
          ? { status: "accepted", messageId: id }
          : { status: "unknown", reason: "The mail provider answered, but not with a message id." };
      }
      const said = brief(body.message);
      const status = response.status;
      if (status === 429) {
        return { status: "rejected", reason: "The mail provider is busy. Try again in a minute." };
      }
      if (status === 401 || status === 403) {
        return {
          status: "rejected",
          reason:
            "The mail provider refused the key or the sender. Check the sending settings and that the sending domain is verified.",
        };
      }
      if (status === 409 || status >= 500) {
        return {
          status: "unknown",
          reason: `The mail provider had a problem (${status}) and may or may not have sent it.`,
        };
      }
      return {
        status: "rejected",
        reason: `The mail provider did not accept the message${said === "" ? "" : `: ${said}`}`,
      };
    },
  };
}
