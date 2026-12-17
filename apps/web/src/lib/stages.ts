/** The eight stages of a file, in order, in the words the team uses. */
export const STAGE_STEPS = [
  { id: "intake", label: "Intake" },
  { id: "requirements", label: "Requirements" },
  { id: "commitment", label: "Commitment" },
  { id: "chasing", label: "Chasing" },
  { id: "settlement", label: "Settlement" },
  { id: "ready-to-sign", label: "Ready to sign" },
  { id: "money-gate", label: "Money gate" },
  { id: "post-closing", label: "Post-closing" },
] as const;

export function stageLabel(stageIndex: number): string {
  return STAGE_STEPS[stageIndex]?.label ?? "Unknown";
}
