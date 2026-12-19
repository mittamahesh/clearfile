/** Where a person goes after signing in when no safe place was asked for. */
export const HOME = "/";

const ORIGIN = "http://clearfile.invalid";
const DECODE_ROUNDS = 3;

/** The text as typed, then decoded one, two and three times. A bad escape counts as a backslash. */
function decodedForms(raw: string): string[] {
  const forms = [raw];
  let current = raw;
  for (let round = 0; round < DECODE_ROUNDS; round += 1) {
    try {
      current = decodeURIComponent(current);
    } catch {
      return [...forms, "\\"];
    }
    forms.push(current);
  }
  return forms;
}

const hasControlCharacter = (text: string): boolean =>
  [...text].some((ch) => ch <= " " || ch === "\u007f");

/**
 * The place to go after signing in, taken from `?next=`. Only a path on this same site is allowed:
 * it must start with one slash, and neither the text nor any decoded form of it may hold a
 * backslash, a second leading slash, a space or a control character. Anything else, and anything
 * that points back at /login, is sent home.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (typeof raw !== "string" || raw.length > 2000 || !raw.startsWith("/")) return HOME;
  for (const form of decodedForms(raw)) {
    if (form.startsWith("//") || form.includes("\\") || hasControlCharacter(form)) return HOME;
  }
  const url = new URL(raw, ORIGIN);
  if (url.pathname === "/login" || url.pathname.startsWith("/login/")) return HOME;
  return `${url.pathname}${url.search}`;
}
