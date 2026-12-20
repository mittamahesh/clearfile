/**
 * Who a message may be written to. An address is read strictly and only the bare address is ever
 * used, so a display name can never add a second recipient. The test-mode allowlist is a list of
 * addresses and "@domain" entries; while one is set, every other address is refused.
 */

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const DOMAIN = new RegExp(`^(?:${LABEL}\\.)+[A-Za-z]{2,63}$`);

/** True if the text holds a control character (a line break, a NUL...). Written without a regex. */
export function hasControlCharacter(text: string): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export interface ParsedAddress {
  /** The bare address, lower case: what is sent to and what the allowlist is compared with. */
  address: string;
  domain: string;
}

/** An address on its own ("a@b.test"), or null if it is not one we can safely send to. */
export function parseAddress(raw: string): ParsedAddress | null {
  const value = raw.trim();
  if (value.length > 254 || value.includes(" ")) return null;
  const at = value.lastIndexOf("@");
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (at < 1 || local.length > 64 || !LOCAL.test(local) || !DOMAIN.test(domain)) return null;
  return { address: `${local}@${domain}`.toLowerCase(), domain: domain.toLowerCase() };
}

/**
 * "Name <a@b.test>" or "a@b.test" as one address, or null. A name that holds a line break or an
 * angle bracket, or anything after the closing bracket, is refused rather than trimmed.
 */
export function parseRecipient(raw: string): ParsedAddress | null {
  if (hasControlCharacter(raw)) return null;
  const open = raw.indexOf("<");
  if (open === -1) return parseAddress(raw);
  const close = raw.indexOf(">");
  if (close !== raw.length - 1 || close < open || raw.indexOf("<", open + 1) !== -1) return null;
  return parseAddress(raw.slice(open + 1, close));
}

export type RecipientCheck = { ok: true; address: string } | { ok: false; reason: string };

/** Decides, for one address, whether we may write to it. */
export interface RecipientPolicy {
  /** True while an allowlist is set (the safe testing mode). */
  readonly restricted: boolean;
  /** The entries, as written, for saying what is allowed. Empty when not restricted. */
  readonly entries: readonly string[];
  check(raw: string): RecipientCheck;
}

export const NOT_AN_ADDRESS = "That is not an email address we can send to.";

/** No allowlist: any one valid address. */
export const ANYONE: RecipientPolicy = {
  restricted: false,
  entries: [],
  check(raw) {
    const parsed = parseRecipient(raw);
    return parsed === null
      ? { ok: false, reason: NOT_AN_ADDRESS }
      : { ok: true, address: parsed.address };
  },
};

/**
 * Reads MAIL_ALLOWED_RECIPIENTS: addresses and "@domain" entries, separated by commas. Anything
 * that is not exactly one of those (a wildcard, a bare domain, a typo) makes the whole list
 * invalid, so a mistake can only ever close the door, never open it. Null means invalid.
 */
export function parseAllowlist(raw: string): RecipientPolicy | null {
  const items = raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  if (items.length === 0) return null;
  const addresses = new Set<string>();
  const domains = new Set<string>();
  for (const item of items) {
    // "*" is a legal character in an address, but here it can only be a mistaken wildcard.
    if (item.includes("*")) return null;
    if (item.startsWith("@")) {
      const domain = item.slice(1);
      if (!DOMAIN.test(domain)) return null;
      domains.add(domain.toLowerCase());
    } else {
      const parsed = parseAddress(item);
      if (parsed === null) return null;
      addresses.add(parsed.address);
    }
  }
  const entries = [...addresses, ...[...domains].map((d) => `@${d}`)];
  return {
    restricted: true,
    entries,
    check(candidate) {
      const parsed = parseRecipient(candidate);
      if (parsed === null) return { ok: false, reason: NOT_AN_ADDRESS };
      if (addresses.has(parsed.address) || domains.has(parsed.domain)) {
        return { ok: true, address: parsed.address };
      }
      return {
        ok: false,
        reason: `Test mode: only these addresses can be written to: ${entries.join(", ")}.`,
      };
    },
  };
}
