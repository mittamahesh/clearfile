import { err, ok, type Result } from "./result";

/** Money is whole cents held in a safe integer. Never a float. */
export type Cents = number;

/** "half-up" rounds a tie away from zero; "floor" goes toward -infinity; "ceil" toward +infinity. */
export type Rounding = "half-up" | "floor" | "ceil";

export type MoneyError = "invalid-cents" | "out-of-range";

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const MIN = BigInt(Number.MIN_SAFE_INTEGER);

export function isCents(value: unknown): value is Cents {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function fromBigint(value: bigint): Result<Cents, "out-of-range"> {
  return value > MAX || value < MIN ? err("out-of-range") : ok(Number(value));
}

function absBigint(value: bigint): bigint {
  return value < 0n ? -value : value;
}

/** Integer division of `num / den` (den > 0) with an explicit rounding rule. */
function divideRounded(num: bigint, den: bigint, rounding: Rounding): bigint {
  const quotient = num / den;
  const remainder = num % den;
  if (remainder === 0n) return quotient;
  const positive = num > 0n;
  if (rounding === "floor") return positive ? quotient : quotient - 1n;
  if (rounding === "ceil") return positive ? quotient + 1n : quotient;
  if (2n * absBigint(remainder) < den) return quotient;
  return positive ? quotient + 1n : quotient - 1n;
}

const MONEY_PATTERN = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?$/;

/**
 * Strictly parses "$1,234.56", "1234.56", "-$5" or "$0.05" into cents.
 * Commas must group thousands, cents must be exactly two digits, and no
 * spaces, signs after the dollar sign, or extra characters are accepted.
 */
export function parseMoney(text: string): Result<Cents, "invalid-money-format" | "out-of-range"> {
  const match = MONEY_PATTERN.exec(text);
  if (!match) return err("invalid-money-format");
  const dollars = BigInt((match[2] as string).replaceAll(",", ""));
  const cents = BigInt(match[3] ?? "0");
  const total = dollars * 100n + cents;
  return fromBigint(match[1] ? -total : total);
}

/** Formats cents as "$1,234.56" (negative as "-$1,234.56"). */
export function formatMoney(cents: Cents): Result<string, "invalid-cents"> {
  if (!isCents(cents)) return err("invalid-cents");
  const abs = absBigint(BigInt(cents));
  const dollars = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const remainder = (abs % 100n).toString().padStart(2, "0");
  return ok(`${cents < 0 ? "-" : ""}$${dollars}.${remainder}`);
}

export function addCents(a: Cents, b: Cents): Result<Cents, MoneyError> {
  if (!isCents(a) || !isCents(b)) return err("invalid-cents");
  return fromBigint(BigInt(a) + BigInt(b));
}

export function subCents(a: Cents, b: Cents): Result<Cents, MoneyError> {
  if (!isCents(a) || !isCents(b)) return err("invalid-cents");
  return fromBigint(BigInt(a) - BigInt(b));
}

export function sumCents(values: readonly Cents[]): Result<Cents, MoneyError> {
  let total = 0n;
  for (const value of values) {
    if (!isCents(value)) return err("invalid-cents");
    total += BigInt(value);
  }
  return fromBigint(total);
}

/** Multiplies cents by a whole-number factor (for example per diem times days). */
export function mulCents(cents: Cents, factor: number): Result<Cents, MoneyError> {
  if (!isCents(cents) || !Number.isSafeInteger(factor)) return err("invalid-cents");
  return fromBigint(BigInt(cents) * BigInt(factor));
}

/**
 * Scales an amount by the exact fraction `numerator / denominator` and rounds
 * the result to a whole cent with the rule you name. Intermediate math is
 * exact (bigint), so there is no float error.
 */
export function scaleCents(
  cents: Cents,
  numerator: number,
  denominator: number,
  rounding: Rounding,
): Result<Cents, MoneyError | "invalid-fraction"> {
  if (!isCents(cents)) return err("invalid-cents");
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    return err("invalid-fraction");
  }
  return fromBigint(
    divideRounded(BigInt(cents) * BigInt(numerator), BigInt(denominator), rounding),
  );
}

/** A percentage of an amount, given in basis points (1000 = 10%, 1 = 0.01%). */
export function percentOf(
  cents: Cents,
  basisPoints: number,
  rounding: Rounding,
): Result<Cents, MoneyError | "invalid-fraction"> {
  return scaleCents(cents, basisPoints, 10_000, rounding);
}

/**
 * Splits `total` in proportion to whole-number `weights` using the largest
 * remainder method: every share is rounded down, then the leftover cents go
 * one each to the shares with the biggest fractional remainders (ties go to
 * the earlier share). The shares always add up to `total` exactly. A negative
 * total is split by its size and negated.
 */
export function allocate(
  total: Cents,
  weights: readonly number[],
): Result<Cents[], MoneyError | "invalid-weights"> {
  if (!isCents(total)) return err("invalid-cents");
  if (weights.length === 0 || !weights.every((w) => Number.isSafeInteger(w) && w >= 0)) {
    return err("invalid-weights");
  }
  const weightSum = weights.reduce((sum, w) => sum + BigInt(w), 0n);
  if (weightSum === 0n) return err("invalid-weights");
  const size = absBigint(BigInt(total));
  const shares = weights.map((w) => (size * BigInt(w)) / weightSum);
  const remainders = weights.map((w, index) => ({ index, rest: (size * BigInt(w)) % weightSum }));
  const leftover = Number(size - shares.reduce((sum, s) => sum + s, 0n));
  remainders.sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1));
  for (const { index } of remainders.slice(0, leftover)) {
    shares[index] = (shares[index] as bigint) + 1n;
  }
  const sign = total < 0 ? -1n : 1n;
  return ok(shares.map((share) => Number(share * sign)));
}

/** Splits `total` into `parts` near-equal shares; the extra cents go to the first shares. */
export function splitEvenly(
  total: Cents,
  parts: number,
): Result<Cents[], MoneyError | "invalid-weights"> {
  if (!Number.isSafeInteger(parts) || parts <= 0 || parts > 100_000) return err("invalid-weights");
  return allocate(total, new Array<number>(parts).fill(1));
}
