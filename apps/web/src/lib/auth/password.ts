import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

/**
 * Password hashing with scrypt (node:crypto). A stored hash is one string,
 * `scrypt$N$r$p$saltBase64$hashBase64`, so the cost can be raised later and old hashes still verify.
 *
 * This file imports nothing from the app on purpose: `pnpm --filter @clearfile/web users:hash`
 * runs it directly with Node. Keep it free of anything Node cannot strip (no enums).
 */

export type ScryptParams = { N: number; r: number; p: number };

/** About 100 ms and 32 MiB per check on a current server core. */
export const DEFAULT_PARAMS: ScryptParams = { N: 32768, r: 8, p: 1 };

const SALT_BYTES = 16;
const KEY_BYTES = 32;
const MIN_N = 16384;
const MAX_MEMORY = 256 * 1024 * 1024;
/** A longer password is refused before any work is done, so it cannot be used to waste time. */
export const MAX_PASSWORD_LENGTH = 1024;

const HASH_SHAPE =
  /^scrypt\$(\d{1,8})\$(\d{1,3})\$(\d{1,3})\$([A-Za-z0-9+/]+={0,2})\$([A-Za-z0-9+/]+={0,2})$/;

export type ParsedHash = ScryptParams & { salt: Buffer; key: Buffer };

function costIsAcceptable({ N, r, p }: ScryptParams): boolean {
  const powerOfTwo = N >= MIN_N && (N & (N - 1)) === 0;
  return powerOfTwo && r >= 1 && p >= 1 && r * p < 2 ** 30 && 128 * N * r <= MAX_MEMORY;
}

/** The parts of a stored hash, or null when the text is not a hash this code would make. */
export function parseHash(stored: string): ParsedHash | null {
  const match = HASH_SHAPE.exec(stored);
  if (match === null) return null;
  const [, n, r, p, salt, key] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  const saltBytes = Buffer.from(salt, "base64");
  const keyBytes = Buffer.from(key, "base64");
  if (!costIsAcceptable(params) || saltBytes.length < SALT_BYTES || keyBytes.length < KEY_BYTES) {
    return null;
  }
  return { ...params, salt: saltBytes, key: keyBytes };
}

/** NFKC, so the same password typed on two keyboards is the same password. */
const normalise = (password: string): string => password.normalize("NFKC");

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

function derive(password: string, salt: Buffer, params: ScryptParams, length: number) {
  const { N, r, p } = params;
  return scryptAsync(normalise(password), salt, length, { N, r, p, maxmem: 256 * N * r });
}

/** Makes the stored hash for a password, with its own random salt. */
export async function hashPassword(
  password: string,
  params: ScryptParams = DEFAULT_PARAMS,
  salt: Buffer = randomBytes(SALT_BYTES),
): Promise<string> {
  if (!costIsAcceptable(params)) throw new Error("Those scrypt settings are not allowed.");
  const key = await derive(password, salt, params, KEY_BYTES);
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

/** True only when the password makes the stored hash. Compared in constant time. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseHash(stored);
  if (parsed === null || password.length > MAX_PASSWORD_LENGTH) return false;
  const candidate = await derive(password, parsed.salt, parsed, parsed.key.length);
  return timingSafeEqual(candidate, parsed.key);
}

let dummyHash: Promise<string> | undefined;

/**
 * Does the same work as a real check and always says no. Used when the email is unknown, so an
 * unknown email and a wrong password take the same time.
 */
export async function verifyAgainstNobody(password: string): Promise<false> {
  dummyHash ??= hashPassword(randomBytes(24).toString("base64"));
  await verifyPassword(password, await dummyHash);
  return false;
}
