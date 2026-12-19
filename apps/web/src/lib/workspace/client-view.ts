import { type DocumentKind, isUnknownClosing, type TitleFile } from "@clearfile/core";
import type { WorkflowContext } from "@clearfile/workflows";
import { formatLongDate, formatShortDate } from "../format";
import { isHeld, stageIndexOf, todayLocal, wallTime } from "./basics";
import { documentsOf } from "./documents";
import type { ClientMilestone, ClientTask, ClientView, FileCard, Labelled } from "./types";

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

/**
 * A step the client is told is done only when something was recorded: a document of that kind is
 * on the file. The date is the day it arrived, on the viewer's clock. Nothing recorded, nothing
 * claimed: the step says what we are waiting for, with no date.
 */
function milestone(
  ctx: WorkflowContext,
  file: TitleFile,
  kind: DocumentKind,
  doneText: (day: string) => string,
  waitingText: string,
): ClientMilestone {
  const opened = file.stageHistory[0]?.at ?? "";
  const days = documentsOf(ctx, file.id)
    .filter((doc) => doc.kind === kind)
    .map((doc) => wallTime(ctx.ledger.docMeta[doc.id]?.receivedAt ?? opened).slice(0, 10))
    .sort();
  const first = days[0];
  return first === undefined
    ? { done: false, detail: waitingText }
    : { done: true, detail: doneText(formatShortDate(first)) };
}

function nowDetail(
  file: TitleFile,
  stageIndex: number,
  contract: boolean,
  search: boolean,
): string {
  if (stageIndex <= 0) {
    return contract
      ? "We have your contract and are opening your file."
      : "We are opening your file. We are waiting for your contract.";
  }
  if (stageIndex <= 2) {
    if (contract && search) return "Our team is reviewing the title search and your contract.";
    if (contract) return "We have your contract. We are waiting on the title search.";
    return search
      ? "We have the title search. We are waiting for your contract."
      : "We are waiting for your contract and the title search.";
  }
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

/** The words and dates a client may see. Nothing internal: no queue, no reads, no money gate. */
export function buildClientView(ctx: WorkflowContext, file: TitleFile, card: FileCard): ClientView {
  const stageIndex = stageIndexOf(file);
  const contract = milestone(
    ctx,
    file,
    "purchase-contract",
    (day) => `Received ${day}`,
    "We have not received it yet. We will update this when we do.",
  );
  const search = milestone(
    ctx,
    file,
    "commitment",
    (day) => `Finished ${day}`,
    "Not finished yet. We will update this when it is.",
  );
  const tasks = ctx.store.requirements
    .list(ctx.tenantId)
    .filter((req) => req.fileId === file.id && req.status === "open" && req.code in CLIENT_TASKS)
    .map((req) => ({ id: req.id, due: req.dueAt, task: CLIENT_TASKS[req.code] }))
    .flatMap(({ id, due, task }) => (task === undefined ? [] : [{ id, due, ...task }]));
  const firstDue = tasks.map((t) => t.due).sort()[0];
  const today = todayLocal();
  return {
    status: clientStatus(ctx, file, card),
    nowDetail: nowDetail(file, stageIndex, contract.done, search.done),
    contract,
    search,
    tasks: tasks.map(({ due: _due, ...task }) => task),
    tasksDue:
      firstDue === undefined
        ? ""
        : `${tasks.length === 1 ? "One thing" : "A few things"} we need from you by ${formatShortDate([firstDue, today].sort().pop() ?? today)}.`,
  };
}
