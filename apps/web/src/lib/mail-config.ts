import {
  ANYONE,
  createResendProvider,
  hasControlCharacter,
  type MailProvider,
  parseAddress,
  parseAllowlist,
  parseRecipient,
  type RecipientPolicy,
  withRecipientPolicy,
} from "@clearfile/mail";
import type { MailRoute } from "@clearfile/workflows";

type Env = Readonly<Record<string, string | undefined>>;

/** Said when nothing is set up. The words are part of the product: tests look for them. */
export const MAIL_NOT_SET_UP_MESSAGE =
  "Sending is not set up: approval records your decision only.";
/** Said when sending was asked for but a setting is wrong. It never repeats a setting. */
export const MAIL_BROKEN_MESSAGE =
  "Sending is set up wrongly, so nothing can be sent: approval records your decision only. Ask whoever runs the server to check the MAIL_ settings.";

/**
 * - `off`: nothing about mail is set. Approving records the decision and sends nothing, as before.
 * - `broken`: mail was asked for and a setting is missing or wrong. The same as `off` (fail
 *   closed), with a message that says the settings need looking at.
 * - `on`: ready to send. `route.policy` is the recipient rule: with MAIL_ALLOWED_RECIPIENTS set it
 *   is the allowlist (test mode), otherwise any one valid address.
 */
export type MailSetup =
  | { mode: "off" }
  | { mode: "broken" }
  | {
      mode: "on";
      route: MailRoute;
      apiKey: string;
      baseUrl?: string;
    };

const present = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

/** A base URL for tests only: https, or plain http to a port on this machine. */
function baseUrlOf(raw: string | undefined): { ok: true; url?: string } | { ok: false } {
  const value = present(raw);
  if (value === undefined) return { ok: true };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false };
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return { ok: false };
  if (url.username !== "" || url.password !== "") return { ok: false };
  return { ok: true, url: url.origin };
}

/**
 * Reads the MAIL_ settings. `MAIL_PROVIDER` turns sending on; today only `resend` exists. It fails
 * closed: anything missing or odd means nothing is sent, and a bad `MAIL_ALLOWED_RECIPIENTS` is a
 * broken setup, never "everyone". The key is read here and nowhere else.
 */
export function readMailSetup(env: Env): MailSetup {
  const provider = present(env.MAIL_PROVIDER)?.toLowerCase();
  if (provider === undefined) return { mode: "off" };
  const apiKey = present(env.MAIL_API_KEY);
  const from = present(env.MAIL_FROM);
  const replyTo = present(env.MAIL_REPLY_TO);
  const base = baseUrlOf(env.MAIL_BASE_URL);
  // A defined MAIL_ALLOWED_RECIPIENTS that holds nothing usable shuts the door: it is never read as unset.
  const allowed = env.MAIL_ALLOWED_RECIPIENTS;
  const policy: RecipientPolicy | null = allowed === undefined ? ANYONE : parseAllowlist(allowed);
  const sender = from === undefined ? null : parseRecipient(from);
  if (
    provider !== "resend" ||
    apiKey === undefined ||
    /\s/.test(apiKey) ||
    hasControlCharacter(apiKey) ||
    sender === null ||
    from === undefined ||
    policy === null ||
    !base.ok ||
    (replyTo !== undefined && parseAddress(replyTo) === null)
  ) {
    return { mode: "broken" };
  }
  return {
    mode: "on",
    apiKey,
    ...(base.url === undefined ? {} : { baseUrl: base.url }),
    route: {
      from,
      ...(replyTo === undefined ? {} : { replyTo }),
      policy,
    },
  };
}

/**
 * The provider the app sends with. It is always wrapped in the recipient rule, so no caller can
 * reach the provider with an address the rule refuses.
 */
export function createMailProvider(
  setup: Extract<MailSetup, { mode: "on" }>,
  fetchImpl?: typeof fetch,
): MailProvider {
  return withRecipientPolicy(
    createResendProvider({
      apiKey: setup.apiKey,
      ...(setup.baseUrl === undefined ? {} : { baseUrl: setup.baseUrl }),
      ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }),
    }),
    setup.route.policy,
  );
}

/** What a screen needs to say about sending, without any setting's value. */
export type SendingView =
  { kind: "demo" } | { kind: "off"; message: string } | { kind: "ready"; testMode: string | null };

/** The demo keeps its outbox; a live office either sends (maybe in test mode) or says it cannot. */
export function sendingView(workspace: "demo" | "live", env: Env): SendingView {
  if (workspace === "demo") return { kind: "demo" };
  const setup = readMailSetup(env);
  if (setup.mode === "off") return { kind: "off", message: MAIL_NOT_SET_UP_MESSAGE };
  if (setup.mode === "broken") return { kind: "off", message: MAIL_BROKEN_MESSAGE };
  const { policy } = setup.route;
  return {
    kind: "ready",
    testMode: policy.restricted
      ? `Test mode: only these addresses can be written to: ${policy.entries.join(", ")}.`
      : null,
  };
}
