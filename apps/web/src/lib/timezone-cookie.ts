/**
 * The viewer's time zone, kept in a cookie so the server can say "today" and "good morning" the way
 * the person's own clock does. It is a preference only: it holds an IANA name such as
 * America/Chicago and no secret. This file has no server imports so the browser can use it too.
 */
export const TIMEZONE_COOKIE = "clearfile-tz";

/** A year, in seconds. */
const MAX_AGE = 60 * 60 * 24 * 365;
const LONGEST_ZONE_NAME = 64;

/** True when Intl knows the zone. Never throws. */
export function isKnownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The IANA zone in a cookie value, or null when it is missing, malformed or not a real zone. */
export function parseTimezone(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  value = value.trim();
  if (value === "" || value.length > LONGEST_ZONE_NAME) return null;
  return isKnownZone(value) ? value : null;
}

/** Reads one cookie out of a `document.cookie` string. */
export function readCookie(header: string, name: string): string | undefined {
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

/** The Set-Cookie text for a zone: a year, Lax, readable by the page (it is not a secret). */
export function timezoneCookieText(zone: string, secure: boolean): string {
  return `${TIMEZONE_COOKIE}=${encodeURIComponent(zone)}; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/**
 * Sets the cookie when it is missing or names another zone. Returns true when it wrote one, so the
 * caller knows the server has not yet seen this zone.
 */
export function syncTimezoneCookie(
  doc: { cookie: string },
  zone: string | null | undefined,
  secure: boolean,
): boolean {
  const known = parseTimezone(zone);
  if (known === null) return false;
  if (parseTimezone(readCookie(doc.cookie, TIMEZONE_COOKIE)) === known) return false;
  doc.cookie = timezoneCookieText(known, secure);
  return true;
}
