export type StepState = "done" | "current" | "upcoming";

/** Whether a step is finished, in progress or still ahead. */
export function stepState(index: number, current: number): StepState {
  if (index < current) return "done";
  return index === current ? "current" : "upcoming";
}
