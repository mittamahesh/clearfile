"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncTimezoneCookie } from "../../lib/timezone-cookie";

/**
 * Tells the server which time zone this browser is in (a cookie, no secret), so dates such as "due
 * today" follow the viewer. When the cookie was missing or changed, the page is read again once so
 * it uses the new zone. Draws nothing.
 */
export function TimezoneCookie() {
  const router = useRouter();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (syncTimezoneCookie(document, zone, window.location.protocol === "https:")) {
      router.refresh();
    }
  }, [router]);
  return null;
}
