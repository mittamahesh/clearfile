import { type DemoRuntime, signOffSettlement } from "@clearfile/workflows";
import type { ActingRole } from "../../lib/acting-user";
import { type ActionResult, done, refused } from "./types";

/** A closer or manager signs off the settlement. It records the decision and sends nothing. */
export function signOff(
  rt: Pick<DemoRuntime, "ctx" | "actAs">,
  role: ActingRole,
  fileId: string,
): ActionResult {
  const user = rt.actAs(role);
  const signed = signOffSettlement(rt.ctx, user, fileId);
  return signed.ok
    ? done(`Settlement signed off by ${user.name}. Nothing was sent and no money moved.`)
    : refused(signed.reason);
}
