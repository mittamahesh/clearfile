export type DemoState = "ready" | "loading" | "empty" | "error";

const STATES: readonly DemoState[] = ["ready", "loading", "empty", "error"];

/**
 * Lists can be previewed in each state with ?state=loading, empty or error.
 * Anything else means the normal screen.
 */
export function parseDemoState(value: string | string[] | undefined): DemoState {
  const first = Array.isArray(value) ? value[0] : value;
  return STATES.find((state) => state === first) ?? "ready";
}
