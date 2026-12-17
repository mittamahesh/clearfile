import { isResolved } from "./checklist";
import type { Context } from "./context";
import { can } from "./permissions";
import { ok, type Result, refuse } from "./result";
import type { Requirement, TitleFile, User } from "./schemas";
import { nextStage, STAGES, type Stage } from "./stages";

/** The facts a guard may look at. The caller gathers them; guards never guess. */
export interface TransitionFacts {
  requirements: readonly Requirement[];
  /** True only when a closer or manager has signed off the settlement. */
  settlementSignedOff: boolean;
  /** Fields where documents disagree or a value is unknown. */
  openConflicts: number;
  /** True only when the money gate released the funds. */
  fundsReleased: boolean;
}

export interface TransitionOptions {
  /** Required to move backwards, for example to reopen settlement. */
  reason?: string;
}

/** Pure check. Returns null when the move is allowed, otherwise the reason it is not. */
export function guardTransition(
  file: TitleFile,
  to: Stage,
  facts: TransitionFacts,
  options: TransitionOptions = {},
): string | null {
  const from = file.stage;
  if (from === to) return `File is already in ${to}`;
  if (from === "post-closing") return "A closed file cannot move back";
  if (STAGES.indexOf(to) < STAGES.indexOf(from)) {
    return options.reason?.trim() ? null : "Moving back needs a written reason";
  }
  if (nextStage(from) !== to) return `Cannot skip from ${from} to ${to}`;
  return GUARDS[to as Entered](file, facts);
}

function unresolved(reqs: readonly Requirement[]): Requirement[] {
  return reqs.filter((r) => !isResolved(r));
}

type Entered = Exclude<Stage, "intake">;
type Guard = (file: TitleFile, facts: TransitionFacts) => string | null;

/** What must be true to enter each stage going forward. Intake is only ever the start. */
const GUARDS: Record<Entered, Guard> = {
  requirements: (file) => {
    const needed = file.type === "purchase" ? ["buyer", "seller"] : ["buyer", "lender"];
    const missing = needed.filter((role) => !file.parties.some((p) => p.role === role));
    return missing.length > 0 ? `Intake is missing: ${missing.join(", ")}` : null;
  },
  commitment: (_file, facts) =>
    facts.requirements.length === 0 ? "The checklist has not been built" : null,
  chasing: (_file, facts) => {
    const commitment = facts.requirements.find((r) => r.code === "commitment");
    return commitment !== undefined && isResolved(commitment)
      ? null
      : "The title commitment is not in yet";
  },
  settlement: (_file, facts) =>
    facts.openConflicts > 0
      ? `${facts.openConflicts} conflicting or unknown value(s) need a person`
      : null,
  "ready-to-sign": (_file, facts) => {
    if (facts.requirements.length === 0) return "The checklist has not been built";
    const open = unresolved(facts.requirements);
    return open.length > 0
      ? `Unsatisfied requirements: ${open.map((r) => r.code).join(", ")}`
      : null;
  },
  "money-gate": (_file, facts) =>
    facts.settlementSignedOff ? null : "The settlement has not been signed off",
  "post-closing": (_file, facts) =>
    facts.fundsReleased ? null : "Funds have not been released through the money gate",
};

/**
 * Moves a file to a new stage if the user may, the move is legal and its guard passes.
 * Every move writes an audit event. A refusal changes nothing and writes nothing.
 */
export function transitionFile(
  ctx: Context,
  actor: User,
  fileId: string,
  to: Stage,
  facts: TransitionFacts,
  options: TransitionOptions = {},
): Result<TitleFile> {
  const file = ctx.store.files.get(actor.tenantId, fileId);
  if (file === undefined) return refuse("File not found");
  if (!can(actor, "file:advance", { tenantId: file.tenantId, fileId })) {
    return refuse(`A ${actor.role} cannot move files between stages`);
  }
  const blocked = guardTransition(file, to, facts, options);
  if (blocked !== null) return refuse(blocked);
  const at = ctx.deps.now();
  const note = options.reason?.trim();
  const moved: TitleFile = {
    ...file,
    stage: to,
    stageHistory: [
      ...file.stageHistory,
      { from: file.stage, to, at, actorId: actor.id, ...(note ? { note } : {}) },
    ],
  };
  ctx.store.files.put(actor.tenantId, moved);
  ctx.audit.record({
    tenantId: actor.tenantId,
    actorId: actor.id,
    action: "file.stage-changed",
    subject: { type: "file", id: file.id },
    before: file.stage,
    after: to,
  });
  return ok(moved);
}
