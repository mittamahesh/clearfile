import { addCureCredit, buildSettlement, type DemoRuntime, shortDate } from "@clearfile/workflows";
import type { ActingRole } from "../../lib/acting-user";
import { type ActionResult, done, refused } from "./types";

/** Adds the credit that brings a fee back under its limit. The three-day clock never moves. */
export function addCredit(
  rt: Pick<DemoRuntime, "ctx" | "actAs">,
  role: ActingRole,
  fileId: string,
): ActionResult {
  const before = buildSettlement(rt.ctx, fileId);
  const owed = before.ok ? before.value.fees.display.cureOutstanding : null;
  const after = addCureCredit(rt.ctx, rt.actAs(role), fileId);
  if (!after.ok) return refused(after.reason);
  const earliest = after.value.clock.earliestClosingDate;
  return done(
    `Credit of ${owed} added. The three-day clock did not restart${earliest === null ? "" : `: the earliest closing date is still ${shortDate(earliest)}`}.`,
  );
}
