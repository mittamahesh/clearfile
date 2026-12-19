import { ACTING_ROLES, type ActingRole } from "../acting-user";
import { parseHash } from "./password";

/** One person who can sign in. The hash is a scrypt string made by `pnpm users:hash`. */
export type AuthUser = { email: string; name: string; role: ActingRole; hash: string };

const MAX_USERS = 200;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hasControlCharacter = (text: string): boolean =>
  [...text].some((ch) => ch < " " || ch === "\u007f");

/** How emails are compared: trimmed, lower case. */
export const normaliseEmail = (email: string): string => email.trim().toLowerCase();

function toUser(entry: unknown): AuthUser | null {
  if (typeof entry !== "object" || entry === null) return null;
  const { email, name, role, hash } = entry as Record<string, unknown>;
  if (typeof email !== "string" || typeof name !== "string" || typeof hash !== "string")
    return null;
  const address = normaliseEmail(email);
  const person = name.trim();
  const staffRole = ACTING_ROLES.find((known) => known === role);
  const ok =
    address.length <= 254 &&
    EMAIL_SHAPE.test(address) &&
    person.length >= 1 &&
    person.length <= 100 &&
    !hasControlCharacter(person) &&
    staffRole !== undefined &&
    parseHash(hash) !== null;
  return ok ? { email: address, name: person, role: staffRole, hash } : null;
}

/**
 * The people in CLEARFILE_USERS. A malformed entry, an entry with the client role, a weak or broken
 * hash and a repeated email are all skipped, never repaired. Nothing here throws or logs.
 */
export function parseUsers(raw: string | undefined): AuthUser[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const users: AuthUser[] = [];
  for (const entry of parsed.slice(0, MAX_USERS)) {
    const user = toUser(entry);
    if (user === null || seen.has(user.email)) continue;
    seen.add(user.email);
    users.push(user);
  }
  return users;
}

/** The current entry for an email, or undefined when that person is not (or no longer) listed. */
export function findUser(users: readonly AuthUser[], email: string): AuthUser | undefined {
  const wanted = normaliseEmail(email);
  return users.find((user) => user.email === wanted);
}
