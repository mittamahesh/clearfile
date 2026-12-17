export type ClassValue = string | false | null | undefined;

/** Join class names, skipping anything falsy. */
export function cx(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
