import { STAGES, type TitleFile } from "@clearfile/core";
import { DEMO_NOW, type WorkflowContext } from "@clearfile/workflows";

/** The demo day. Fixed, so screens and tests never depend on the real clock. */
export const NOW = DEMO_NOW;
export const TODAY = DEMO_NOW.slice(0, 10);

export function stageIndexOf(file: TitleFile): number {
  return STAGES.indexOf(file.stage);
}

/** True while a changed payment instruction is waiting for a person to verify it by phone. */
export function isHeld(ctx: WorkflowContext, fileId: string): boolean {
  return ctx.ledger.instructions[fileId]?.changePending === true;
}
