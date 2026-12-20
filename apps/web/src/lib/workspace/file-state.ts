import { can, type PracticeModel, practiceRules, type User } from "@clearfile/core";
import { stateName } from "@clearfile/rules";
import { changeFileState, type DemoRuntime, stateNotice } from "@clearfile/workflows";
import type { ActionResult } from "./commands";

const PRACTICE_LABEL: Record<PracticeModel, string> = {
  escrow: "Escrow",
  attorney: "Attorney",
  "title-company": "Title company",
};

/** What the file page says about the file's own state: where it is, how closings go there, and why. */
export type StateModel = {
  fileId: string;
  state: string;
  /** "WA" and its name, "WA, Washington". */
  heading: string;
  /** The practice model of the file and who attends its closing, from the file itself. */
  practice: string;
  /** Set while the state is only assumed because the address gave none. */
  notice: string | null;
  /** A person who may advance the file can change the state while the file is at intake. */
  canChange: boolean;
};

export function buildStateModel(rt: DemoRuntime, fileId: string, actor: User): StateModel | null {
  const file = rt.ctx.store.files.get(rt.ctx.tenantId, fileId);
  if (file === undefined) return null;
  const name = stateName(file.state);
  return {
    fileId,
    state: file.state,
    heading: name === null ? file.state : `${file.state}, ${name}`,
    practice: `${PRACTICE_LABEL[file.statePracticeModel]} practice. At closing: ${practiceRules(file.statePracticeModel).closingAttendees.join(", ")}.`,
    notice: stateNotice(file),
    canChange:
      file.stage === "intake" && can(actor, "file:advance", { tenantId: rt.ctx.tenantId, fileId }),
  };
}

/** A person sets the state of a file at intake. The workflow checks the person and the code. */
export function changeStateNow(
  rt: DemoRuntime,
  actor: User,
  fileId: string,
  state: string,
): ActionResult {
  const changed = changeFileState(rt.ctx, actor, fileId, state);
  return changed.ok
    ? { ok: true, message: `The state is ${changed.value.state}. The checklist will follow it.` }
    : { ok: false, message: changed.reason };
}
