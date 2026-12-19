import { isUnknownClosing, type TitleFile } from "@clearfile/core";
import type { WorkflowContext } from "@clearfile/workflows";
import { formatLongDate, formatShortDate } from "../format";
import { isHeld, stageIndexOf, todayLocal, wallTime } from "./basics";
import type { ClientTask, ClientView, FileCard, Labelled } from "./types";

/** Only these requirements are ever something the client does. Everything else is our work. */
const CLIENT_TASKS: Record<string, Omit<ClientTask, "id">> = {
  "escrow-instructions": {
    title: "Sign your escrow instructions",
    detail: "We will send them to you to sign. Call us if you would like to go over them first.",
    action: "Call us about this",
  },
  "closing-attendees": {
    title: "Tell us who is coming to closing",
    detail: "Let us know who will be at the table so we can have everything ready.",
    action: "Call us to confirm",
  },
};

function clientStatus(ctx: WorkflowContext, file: TitleFile, card: FileCard): Labelled {
  if (file.stage === "post-closing") return { tone: "clear", label: "Closed" };
  if (isHeld(ctx, file.id) || card.status.tone === "review") {
    return { tone: "review", label: "We are checking a detail" };
  }
  if (card.stageIndex >= 5) return { tone: "clear", label: "Almost there" };
  return card.status.tone === "waiting"
    ? { tone: "waiting", label: "Waiting on a document" }
    : { tone: "clear", label: "On track" };
}

function nowDetail(file: TitleFile, stageIndex: number): string {
  if (stageIndex <= 0) return "We have your contract and are opening your file.";
  if (stageIndex <= 2) return "Our team is reviewing the title search and your contract.";
  if (stageIndex === 3) return "We are collecting the last documents from the lender and others.";
  if (stageIndex === 4) {
    return "Your Closing Disclosure is being checked. You will get it at least three business days before closing.";
  }
  if (stageIndex >= 7) return "Your closing is complete. Thank you.";
  if (isUnknownClosing(file.closingDate)) {
    return "Your signing date is not set yet. We will tell you as soon as it is.";
  }
  return `Your signing is set for ${formatLongDate(file.closingDate)}. Bring a photo ID.`;
}

function stageDate(file: TitleFile, to: TitleFile["stage"]): string | null {
  const entry = file.stageHistory.find((item) => item.to === to);
  return entry === undefined ? null : wallTime(entry.at).slice(0, 10);
}

/** The words and dates a client may see. Nothing internal: no queue, no reads, no money gate. */
export function buildClientView(ctx: WorkflowContext, file: TitleFile, card: FileCard): ClientView {
  const stageIndex = stageIndexOf(file);
  const opened = stageDate(file, "intake");
  const searched = stageDate(file, "commitment");
  const tasks = ctx.store.requirements
    .list(ctx.tenantId)
    .filter((req) => req.fileId === file.id && req.status === "open" && req.code in CLIENT_TASKS)
    .map((req) => ({ id: req.id, due: req.dueAt, task: CLIENT_TASKS[req.code] }))
    .flatMap(({ id, due, task }) => (task === undefined ? [] : [{ id, due, ...task }]));
  const firstDue = tasks.map((t) => t.due).sort()[0];
  const today = todayLocal();
  return {
    status: clientStatus(ctx, file, card),
    nowDetail: nowDetail(file, stageIndex),
    doneDetails: [
      opened === null ? "Received" : `Received ${formatShortDate(opened)}`,
      searched === null ? "In progress" : `Finished ${formatShortDate(searched)}`,
    ],
    tasks: tasks.map(({ due: _due, ...task }) => task),
    tasksDue:
      firstDue === undefined
        ? ""
        : `${tasks.length === 1 ? "One thing" : "A few things"} we need from you by ${formatShortDate([firstDue, today].sort().pop() ?? today)}.`,
  };
}
