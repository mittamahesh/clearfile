"use client";

import { useEffect } from "react";
import { hashTarget } from "../lib/hash-target";

/**
 * Scrolls to the element a URL hash points at once this page's content is really on screen.
 * On a hard load the page streams in after its loading skeleton, and the browser has already
 * spent the hash on content that was not there yet, so `#review` would not scroll. Render this
 * inside the streamed page, so it runs only after the content exists.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = hashTarget(window.location.hash);
    if (id === null) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
