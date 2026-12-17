import { DEMO_NOW, type DemoFile, TEAM, TENANT } from "./demo-data";
import { daysBetween, formatLongDate, plural } from "./format";

const CLIENT_STEPS = [
  { id: "contract", title: "Contract received" },
  { id: "search", title: "Title search finished" },
  { id: "documents", title: "Collecting final documents" },
  { id: "disclosure", title: "Review your Closing Disclosure" },
  { id: "sign", title: "Sign and get your keys" },
] as const;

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
  status: DemoFile["client"]["status"];
  closingLine: string;
  steps: Array<{ id: string; title: string; detail?: string }>;
  current: number;
  tasks: DemoFile["client"]["tasks"];
  tasksIntro: string;
  closer: { name: string; firstName: string };
  tenant: string;
  phone: string;
  buyer: string;
};

function closingLine(closesOn: string, now: string): string {
  const days = daysBetween(now, closesOn);
  return days < 0
    ? `Closed on ${formatLongDate(closesOn)}`
    : `Closing on ${formatLongDate(closesOn)}`;
}

/** What a client sees. Plain words, no internal stage names, nothing they can change. */
export function buildStatusView(file: DemoFile, now = DEMO_NOW): ClientStatusView {
  const current = clientStepIndex(file.stageIndex);
  const { client } = file;
  const steps = CLIENT_STEPS.map((step, index) => {
    const detail =
      index < 2 ? client.doneDetails[index] : index === current ? client.nowDetail : undefined;
    return detail ? { ...step, detail } : { ...step };
  });
  const owner = TEAM.find((member) => member.id === file.ownerId) ?? TEAM[0];
  const closerName = owner?.name ?? "Your closer";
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
        : client.tasksDue || `${plural(client.tasks.length, "thing")} we need from you.`,
    closer: { name: closerName, firstName: closerName.split(" ")[0] ?? closerName },
    tenant: TENANT.name,
    phone: TENANT.phone,
    buyer: file.buyer,
  };
}
