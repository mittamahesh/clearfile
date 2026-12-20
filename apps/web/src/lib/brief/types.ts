import type { ClockView, PayoffView } from "@clearfile/workflows";
import type { StatusTone } from "../workspace/types";

/**
 * The closing brief: one answer to "can this close, what is wrong, what do I do next?". It is worked
 * out by plain code from what is already on the file. Nothing here calls an AI, sends anything or
 * moves money, and nothing here changes a rule of the money gate: the gate's own answer is read.
 */

/** In the order they are shown. */
export const GATE_IDS = [
  "payoff",
  "wire",
  "hoa",
  "title",
  "liens",
  "contract",
  "clock",
  "checklist",
] as const;
export type GateId = (typeof GATE_IDS)[number];

/** "not-seen" is unknown: nothing has been read, so it is never counted as clear or as zero. */
export type GateState = "clear" | "needs-you" | "waiting" | "not-seen";

/** A value as it was read: the words and the page it stands on. */
/** `href` opens the page where it was read. */
export type Evidence = { quote: string; page: number; href: string };

export type Note = { text: string; evidence?: Evidence };

/** One thing a person can do, who should do it, when, and the exact place that does it. */
export type BriefAction = { label: string; href: string; who: string; when: string | null };

export type Gate = {
  id: GateId;
  label: string;
  state: GateState;
  /** Payment is held until a person phones the lender. Shown in red, listed first. */
  held: boolean;
  /** One plain sentence with the figure and where it came from. */
  sentence: string;
  evidence: Evidence | null;
  /** More lines under the sentence (flags, fees, differing addresses). */
  notes: Note[];
  action: BriefAction | null;
};

export type Draft = {
  id: string;
  to: string;
  /** Who it goes to, in words: "Dana Reyes (HOA manager)". */
  recipient: string;
  subject: string;
  body: string;
  /** The code of the requirement it chases, or null. */
  requirementCode: string | null;
  writtenBy: string;
  /** Who can approve it (someone other than the writer), or null when nobody can. */
  approver: string | null;
};

export type HeadlineKind = "ready" | "not-ready" | "waiting" | "closed";

export type Headline = {
  kind: HeadlineKind;
  label: string;
  tone: StatusTone;
  /** One line under the headline: the most urgent reason, or what is awaited. */
  detail: string;
  /** Rows that need the person (needs you, or not seen yet). */
  fixCount: number;
};

export type NextStep = BriefAction & {
  gateId: GateId;
  /** The drafted message to review in place, when the step is to approve one. */
  draft: Draft | null;
};

export type Brief = {
  headline: Headline;
  gates: Gate[];
  /** At most three, most urgent first. */
  next: NextStep[];
};

/** One value of a reading. A value that is not "accepted" is unknown and never used as a number. */
export type FieldRead = {
  status: "accepted" | "needs-human" | "unknown";
  value: string | null;
  quote: string | null;
  page: number | null;
};

export type Reading = { documentId: string; fields: Record<string, FieldRead> };

export type ReadingKind =
  | "purchase-contract"
  | "commitment"
  | "lien-search-report"
  | "municipal-search-response"
  | "tax-bill"
  | "payoff-letter"
  | "hoa-statement";

export type Req = {
  code: string;
  label: string;
  open: boolean;
  /** A document of the kind that satisfies it is on the file. */
  received: boolean;
  dueAt: string;
  ownerRole: string;
  /** The day a follow-up for it last went out, or null if none has. */
  askedOn: string | null;
};

export type ScheduleItem = { text: string; page: number };

/** What the commitment's own text lists: null when no Schedule B could be found. */
export type Schedule = {
  documentId: string;
  requirements: ScheduleItem[];
  exceptions: ScheduleItem[];
};

export type ReleaseCheck = {
  name: string;
  status: "pass" | "held" | "fail";
  detail: string;
  nextStep: string;
};

export type ResaleInput = {
  certificateSeen: boolean;
  totalDue: { cents: number | null; quote: string | null; page: number | null };
  regular: {
    cents: number | null;
    period: string | null;
    quote: string | null;
    page: number | null;
  };
  special: { text: string | null; quote: string | null; page: number | null };
  transferFeeTotalCents: number | null;
  transferFeeReason: string | null;
  flags: {
    code: string;
    severity: "high" | "medium" | "info";
    title: string;
    detail: string;
  }[];
};

export type BriefInput = {
  fileId: string;
  slug: string;
  today: string;
  /** The planned closing date, or null while it is not set. */
  closingDate: string | null;
  stage: string;
  /** The file has been started: its checklist is built. */
  started: boolean;
  /** A live office: the payoff details can be typed on the file page. */
  live: boolean;
  readings: Partial<Record<ReadingKind, Reading>>;
  requirements: Req[];
  schedule: Schedule | null;
  payoff: PayoffView;
  clock: ClockView;
  /** The payoff-variance flag: open until a person closes it. */
  varianceFlag: { open: boolean; documentId: string } | null;
  instructions: null | {
    hasRequested: boolean;
    hasVerified: boolean;
    changePending: boolean;
    requestedLastFour: string | null;
    verifiedLastFour: string | null;
    /** The lender's phone already on file, or null. */
    lenderPhone: string | null;
  };
  release: null | { canRelease: boolean; checks: ReleaseCheck[] };
  resale: ResaleInput | null;
  drafts: Draft[];
};
