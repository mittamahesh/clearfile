import { STAGES, type TitleFile } from "@clearfile/core";
import type { WorkflowContext } from "@clearfile/workflows";
import { officeNow, viewerWallTime } from "../office-clock";
import { viewerZone } from "../viewer-zone";

/**
 * "Now" on the viewer's wall clock. In the demo it is the fixed demo moment, so screens and tests
 * never depend on the real clock; in a live workspace it is the real time in the viewer's zone
 * (their cookie, else OFFICE_TIMEZONE, else America/Chicago). Read it per request, never at module
 * load, so a long-running server never freezes a day.
 */
export const nowLocal = (): string => officeNow(process.env, undefined, viewerZone());

/** Today's date ("YYYY-MM-DD") on the viewer's wall clock. */
export const todayLocal = (): string => nowLocal().slice(0, 10);

/** A saved moment (UTC in a live workspace) as the wall clock the viewer reads. */
export const wallTime = (at: string): string => viewerWallTime(at, process.env, viewerZone());

export function stageIndexOf(file: TitleFile): number {
  return STAGES.indexOf(file.stage);
}

/** True while a changed payment instruction is waiting for a person to verify it by phone. */
export function isHeld(ctx: WorkflowContext, fileId: string): boolean {
  return ctx.ledger.instructions[fileId]?.changePending === true;
}
