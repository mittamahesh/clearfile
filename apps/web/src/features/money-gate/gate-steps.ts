import type { Approval, CallBackRecord } from "@clearfile/core";
import type { CheckRow } from "./gate-model";

export type StepState = "done" | "current" | "upcoming";

export type StepModel = {
  id: "call" | "verify" | "request" | "approve" | "authorise";
  title: string;
  /** Who normally does this step. */
  who: string;
  /** What is true now, in one sentence. */
  detail: string;
  state: StepState;
};

export type StepsInput = {
  checks: readonly CheckRow[];
  approval: Approval | undefined;
  authorised: boolean;
  callBack: CallBackRecord | null;
  pending: boolean;
};

/** The five things that clear a held wire, in order, and which one is next. */
export function buildSteps(input: StepsInput): StepModel[] {
  const passes = (id: CheckRow["id"]) =>
    input.checks.some((c) => c.id === id && c.status === "pass");
  const verified = passes("instructions-locked") && passes("instructions-unchanged");
  const flags = [
    passes("call-back-verified"),
    verified,
    input.approval !== undefined,
    passes("dual-approval"),
    input.authorised,
  ];
  const next = flags.indexOf(false);
  const base: Array<Omit<StepModel, "state">> = [
    {
      id: "call",
      title: "Call the lender on the number on file",
      who: "Anyone on the closing team",
      detail:
        input.callBack === null
          ? "Use the number we already had, never one from the email. Then record the call."
          : "A call has been recorded.",
    },
    {
      id: "verify",
      title: "Verify the new instructions",
      who: "Whoever made the call",
      detail: verified
        ? "The instructions are verified."
        : "Once the call is recorded, confirm the new account.",
    },
    {
      id: "request",
      title: "Ask for the release",
      who: "The processor who prepares it",
      detail: input.approval
        ? "The release has been requested."
        : "The preparer asks. They can never approve it.",
    },
    {
      id: "approve",
      title: "Two other people approve",
      who: "A closer and a manager",
      detail: `${input.approval?.approvals.length ?? 0} of ${input.approval?.requiredApprovers ?? 2} approved.`,
    },
    {
      id: "authorise",
      title: "Authorise the release",
      who: "A person who did not prepare it",
      detail: input.authorised
        ? "A person authorised it. Nothing is sent from here."
        : "Opens only when every check passes.",
    },
  ];
  return base.map((step, index) => ({
    ...step,
    state: flags[index] ? "done" : index === next ? "current" : "upcoming",
  }));
}
