/**
 * The element id a URL hash points at ("#review" is "review"), or null when there is none.
 * A hash that is not valid percent-encoding is read as written, never thrown on.
 */
export function hashTarget(hash: string): string | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (raw === "") return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
