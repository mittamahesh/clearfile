/**
 * Every rule returns a discriminated result. Unknown or invalid input is
 * `{ ok: false, reason }`; the rules never guess a value, they hand the case
 * to a person.
 */
export type Ok<T> = { ok: true; value: T };
export type Err<R extends string = string> = { ok: false; reason: R };
export type Result<T, R extends string = string> = Ok<T> | Err<R>;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<R extends string>(reason: R): Err<R> {
  return { ok: false, reason };
}

/**
 * For values that earlier validation has already proven cannot fail. Throws
 * if that proof was wrong, so a bug is loud instead of becoming a wrong amount.
 */
export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`rules invariant broken: ${result.reason}`);
  return result.value;
}
