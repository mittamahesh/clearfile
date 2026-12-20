import type { Headline } from "../brief/types";

/** Shapes the screens read. They are built from the shared workspace in this folder. */

export type StatusTone = "clear" | "review" | "held" | "waiting";

export type Labelled = { tone: StatusTone; label: string };

export type TeamMember = { id: string; name: string; role: string };

export type RequirementState = "done" | "review" | "waiting" | "received";

export type RequirementRow = {
  id: string;
  label: string;
  state: RequirementState;
  /** One line under the label. */
  note?: string;
};

export type DocumentRow = {
  id: string;
  name: string;
  from: string;
  pages: number;
  /** Date received, YYYY-MM-DD. */
  receivedOn: string;
  status: Labelled;
  /** The assistant can read this kind of document. */
  readable: boolean;
  /** A short line under the name, such as why a person must handle it. Null when there is none. */
  note: string | null;
  /** It has been read three times already. */
  read: boolean;
};

export type ActivityEntry = {
  id: string;
  /** ISO time. */
  at: string;
  /** Who acted. "assistant" is shown without a name. */
  actor: string;
  text: string;
};

/** What a list of files needs from each file. */
export type FileCard = {
  id: string;
  address: string;
  buyer: string;
  seller: string;
  lender: string;
  /** Closing date, YYYY-MM-DD. */
  closesOn: string;
  /** Zero-based stage index, 0 to 7. */
  stageIndex: number;
  status: Labelled;
  /** The closing brief's one headline: the same words on Today, Files and the file page. */
  brief: Headline;
  owner: TeamMember;
  /** Requirements still open and late, or waiting on someone else. */
  waiting: number;
  /** Set only on the sample file, which is made up and can be removed in one click. */
  sample?: true;
};

export type ClientTask = { id: string; title: string; detail: string; action: string };

/** One thing the client is told about: whether it happened, and one plain line about it. */
export type ClientMilestone = { done: boolean; detail: string };

/** Everything a client may see. Plain words only. */
export type ClientView = {
  status: Labelled;
  /** One plain sentence about what is happening now. */
  nowDetail: string;
  /** The contract step: done only once a contract is on the file. */
  contract: ClientMilestone;
  /** The title search step: done only once the title commitment is on the file. */
  search: ClientMilestone;
  tasks: readonly ClientTask[];
  tasksDue: string;
};

export type FileDetail = FileCard & {
  requirements: RequirementRow[];
  documents: DocumentRow[];
  client: ClientView;
};

export type QueueReason =
  | "held"
  | "mismatch"
  | "over-limit"
  | "approve"
  | "choose"
  | "unreadable"
  | "unmatched"
  | "new-file"
  | "overdue";

export type QueueItem = {
  id: string;
  /** The file it belongs to, or "unfiled" for mail that matched none. */
  fileId: string;
  reason: QueueReason;
  summary: string;
  /** When the person needs to act by, YYYY-MM-DD (or with a time). Null when nothing is due. */
  dueAt: string | null;
  ownerId: string;
  ownerName: string;
  /** The role that owns it, so Today can show what is yours. */
  ownerRole: string;
  href: string;
  actionLabel: string;
};

export type OvernightEvent = {
  id: string;
  tone: "danger" | "info" | "clear";
  what: string;
  where: string;
  at: string;
};

export const UNFILED_ID = "unfiled";

/** What a queue item or inbox row shows for mail that belongs to no file (never a best guess). */
export const UNMATCHED_MAIL = "Unmatched mail";
