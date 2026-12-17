/** Shapes for the synthetic demo data. Wave-2 work swaps these for the real core types. */

export type StatusTone = "clear" | "review" | "held" | "waiting";

export type Labelled = { tone: StatusTone; label: string };

export type TeamMember = { id: string; name: string; role: string };

export type RequirementState = "done" | "review" | "waiting" | "received";

export type Requirement = {
  id: string;
  label: string;
  state: RequirementState;
  /** One line under the label. */
  note?: string;
  /** Label of a button that acts on this requirement, such as "Send follow-up". */
  action?: string;
};

export type DemoDocument = {
  id: string;
  name: string;
  from: string;
  pages: number;
  /** Date received, YYYY-MM-DD. */
  receivedOn: string;
  status: Labelled;
};

export type ActivityEntry = {
  id: string;
  /** Local time, YYYY-MM-DDTHH:MM. */
  at: string;
  /** Who acted. "assistant" is shown without a name. */
  actor: string;
  text: string;
};

/** One value read from a document: what it says, where, and how sure the reads were. */
export type ReviewField = {
  label: string;
  value: string;
  detail: string;
  /** Three-read agreement, when the value was read by the AI. */
  reads?: { agree: number; of: number };
  /** Draws the eye to the value. */
  emphasis?: "review";
};

export type DocumentReview = {
  title: string;
  source: string;
  pages: number;
  /** Total payoff in whole cents. */
  totalCents: number;
  /** The estimate already on the file, in whole cents. */
  estimateCents: number;
  /** Date the letter stops being good, YYYY-MM-DD. */
  goodThrough: string;
  fields: ReviewField[];
  actions: { primary: string; others: string[] };
};

export type DemoFile = {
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
  /** How the closing looks, shown in "Next closings". */
  closing: Labelled;
  ownerId: string;
  /** Opaque token in the client status link. */
  statusToken: string;
  requirements: Requirement[];
  documents: DemoDocument[];
  activity: ActivityEntry[];
  review?: DocumentReview;
  client: ClientView;
};

export type ClientTask = { id: string; title: string; detail: string; action: string };

export type ClientView = {
  status: Labelled;
  /** One plain sentence about what is happening now. */
  nowDetail: string;
  /** Dates behind the first two steps, plain language. */
  doneDetails: string[];
  tasks: readonly ClientTask[];
  tasksDue: string;
};

export type QueueReason = "held" | "mismatch" | "over-limit" | "approve" | "new-file";

export type QueueItem = {
  id: string;
  fileId: string;
  reason: QueueReason;
  summary: string;
  /** When the person needs to act by, YYYY-MM-DDTHH:MM. */
  dueAt: string;
  ownerId: string;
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

export type IntakeField = {
  label: string;
  value: string;
  detail: string;
  reads: { agree: number; of: number };
  /** Set when the reads disagree and a person must choose. */
  choices?: string[];
};

export type IntakeHighlight = { id: string; text: string; field: string };

export type IntakeResult = {
  address: string;
  document: string;
  pages: number;
  fields: IntakeField[];
  highlights: IntakeHighlight[];
  requirementsCount: number;
};
