import { isUnknownClosing } from "@clearfile/core";
import { daysBetween, formatLongDate } from "./format";
import type { ClientView, FileDetail, TeamMember } from "./workspace/types";

/** The office's public number on the client page. Synthetic. */
export const OFFICE_PHONE = "(512) 555-0100";

const CLIENT_STEPS: readonly { id: string; title: string; waitingTitle?: string }[] = [
  { id: "contract", title: "Contract received", waitingTitle: "Waiting for your contract" },
  { id: "search", title: "Title search finished", waitingTitle: "Waiting on the title search" },
  { id: "documents", title: "Collecting final documents" },
  { id: "disclosure", title: "Review your Closing Disclosure" },
  { id: "sign", title: "Sign and get your keys" },
];

/** Map the eight internal stages onto the five steps a client understands. */
export function clientStepIndex(stageIndex: number): number {
  if (stageIndex <= 0) return 0;
  if (stageIndex <= 2) return 1;
  if (stageIndex === 3) return 2;
  if (stageIndex === 4) return 3;
  return stageIndex >= 7 ? CLIENT_STEPS.length : 4;
}

export type ClientStatusView = {
  address: string;
  status: ClientView["status"];
  closingLine: string;
  steps: Array<{ id: string; title: string; detail?: string; state?: "waiting" }>;
  current: number;
  tasks: ClientView["tasks"];
  tasksIntro: string;
  closer: { name: string; firstName: string };
  tenant: string;
  phone: string;
  buyer: string;
};

function closingLine(closesOn: string, now: string): string {
  if (isUnknownClosing(closesOn)) return "Your closing date is not set yet";
  return daysBetween(now, closesOn) < 0
    ? `Closed on ${formatLongDate(closesOn)}`
    : `Closing on ${formatLongDate(closesOn)}`;
}

/**
 * What a client sees. Plain words, no internal stage names, nothing they can change. It takes
 * only the fields below, so a staff-only value can not leak into this page by accident.
 */
export function buildStatusView(
  file: Pick<FileDetail, "address" | "buyer" | "closesOn" | "stageIndex" | "client">,
  tenant: string,
  closer: TeamMember,
  now: string,
): ClientStatusView {
  const current = clientStepIndex(file.stageIndex);
  const { client } = file;
  // The first two steps are claims about what happened, so they say it only when it did.
  const milestones = [client.contract, client.search];
  const steps = CLIENT_STEPS.map((step, index) => {
    const milestone = milestones[index];
    const done = milestone?.done ?? true;
    const title = done ? step.title : (step.waitingTitle ?? step.title);
    const detail = index === current ? client.nowDetail : (milestone?.detail ?? undefined);
    // Before the step the client is on, but not done: open, with what we are waiting for.
    const state = !done && index < current ? ({ state: "waiting" } as const) : {};
    return detail ? { id: step.id, title, detail, ...state } : { id: step.id, title, ...state };
  });
  return {
    address: file.address,
    status: client.status,
    closingLine: closingLine(file.closesOn, now),
    steps,
    current,
    tasks: client.tasks,
    tasksIntro:
      client.tasks.length === 0
        ? "Nothing needed from you right now. We will tell you as soon as that changes."
        : client.tasksDue,
    closer: { name: closer.name, firstName: closer.name.split(" ")[0] ?? closer.name },
    tenant,
    phone: OFFICE_PHONE,
    buyer: file.buyer,
  };
}
