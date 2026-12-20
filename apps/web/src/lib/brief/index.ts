import type { WorkflowContext } from "@clearfile/workflows";
import { isLiveMode } from "../live-mode";
import { todayLocal } from "../workspace/basics";
import { computeBrief } from "./compute";
import { gatherBriefInput } from "./gather";
import type { Brief } from "./types";

export { computeBrief } from "./compute";
export type { Brief, BriefAction, Gate, Headline, NextStep } from "./types";

/** The closing brief of one file, worked out now from what is on it. Null when there is no such file. */
export function buildBrief(ctx: WorkflowContext, fileId: string): Brief | null {
  const input = gatherBriefInput(ctx, fileId, { today: todayLocal(), live: isLiveMode() });
  return input === null ? null : computeBrief(input);
}
