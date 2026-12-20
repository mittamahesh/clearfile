import {
  can,
  ok,
  practiceModelForState,
  type Result,
  refuse,
  type TitleFile,
  type User,
} from "@clearfile/core";
import { OFFICE_HOME_STATE, parseStateCode, stateFromAddress } from "@clearfile/rules";
import type { WorkflowContext } from "./state";

/** The office's home state: used for a new file only when no state can be read from its address. */
export const DEFAULT_FILE_STATE: string = OFFICE_HOME_STATE;

/** The three fields of a file that follow from its state. They are always set together. */
export type FileStateFields = Pick<TitleFile, "state" | "statePracticeModel" | "stateSource">;

/** A state a person chose or typed. The practice model follows from it. */
export const enteredState = (state: string): FileStateFields => ({
  state,
  statePracticeModel: practiceModelForState(state),
  stateSource: "entered",
});

/**
 * The state of a file from its address. When the address does not end with a state, the office's
 * home state is used and the file is marked "assumed", so a person is asked to confirm it.
 */
export function stateFromReading(address: string | null): FileStateFields {
  const found = address === null ? null : stateFromAddress(address);
  const state = found ?? DEFAULT_FILE_STATE;
  return {
    state,
    statePracticeModel: practiceModelForState(state),
    stateSource: found === null ? "assumed" : "address",
  };
}

/** The plain sentence shown while a file's state is only assumed. Null once it is settled. */
export const stateNotice = (file: Pick<TitleFile, "state" | "stateSource">): string | null =>
  file.stateSource === "assumed"
    ? `State not found in the address: set to ${file.state}. Change it.`
    : null;

const SOURCE_WORDS: Record<NonNullable<TitleFile["stateSource"]>, string> = {
  address: "read from the address",
  entered: "entered by a person",
  assumed: "assumed, not in the address",
};

/**
 * A person sets the state of a file that is still at intake. The practice model is worked out
 * again from it, and the change is written to the audit log. Once the checklist is built it is
 * fixed for the state it was built for, so the state cannot change then.
 */
export function changeFileState(
  ctx: WorkflowContext,
  user: User,
  fileId: string,
  raw: string,
): Result<{ state: string }> {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  if (!can(user, "file:advance", { tenantId: ctx.tenantId, fileId })) {
    return refuse(`A ${user.role} cannot change a file`);
  }
  if (file.stage !== "intake") return refuse("The file has started, so its state is fixed here");
  const state = parseStateCode(raw);
  if (state === null) return refuse("Choose a two-letter state, like WA.");
  if (file.state === state && file.stateSource === "entered") return ok({ state });
  ctx.store.files.put(ctx.tenantId, { ...file, ...enteredState(state) });
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: user.id,
    action: "file.state-changed",
    subject: { type: "file", id: fileId },
    before: `${file.state} (${file.stateSource === undefined ? "set when the file was opened" : SOURCE_WORDS[file.stateSource]})`,
    after: `${state} (entered by ${user.name})`,
  });
  return ok({ state });
}
