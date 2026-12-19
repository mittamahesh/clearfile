import { cookies } from "next/headers";
import { cache } from "react";
import { isLiveMode } from "./live-mode";
import { parseTimezone, TIMEZONE_COOKIE } from "./timezone-cookie";

/** One slot per request (React's cache), so sync code can read what the cookie said. */
const slot = cache((): { zone: string | null } => ({ zone: null }));

/**
 * Reads the viewer's time zone cookie into this request's slot. Only a live workspace uses it; the
 * demo keeps its fixed moment. Outside a request there are no cookies, which is the same as none.
 */
export async function rememberViewerZone(): Promise<void> {
  if (!isLiveMode()) return;
  try {
    slot().zone = parseTimezone((await cookies()).get(TIMEZONE_COOKIE)?.value);
  } catch {
    slot().zone = null;
  }
}

/** The viewer's zone for this request, or null when the cookie is missing or not a real zone. */
export const viewerZone = (): string | null => slot().zone;
