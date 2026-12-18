import type { Result } from "@clearfile/core";

/** A value that must be there. Missing means a bug, so it stops loudly instead of guessing. */
export function present<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is missing`);
  return value;
}

/** The value of a result that cannot have been refused at this point. */
export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}
