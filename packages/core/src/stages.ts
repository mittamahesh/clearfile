export const STAGES = [
  "intake",
  "requirements",
  "commitment",
  "chasing",
  "settlement",
  "ready-to-sign",
  "money-gate",
  "post-closing",
] as const;

export type Stage = (typeof STAGES)[number];

/** The stage after this one, or null after the last stage. */
export function nextStage(stage: Stage): Stage | null {
  return STAGES[STAGES.indexOf(stage) + 1] ?? null;
}

/** The stage before this one, or null before the first stage. */
export function previousStage(stage: Stage): Stage | null {
  return STAGES[STAGES.indexOf(stage) - 1] ?? null;
}
