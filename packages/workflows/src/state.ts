import type {
  DocumentKind as AiKind,
  ExtractedValue as AiValue,
  InboundClassification,
  ReadOutcome,
  ResaleReading,
} from "@clearfile/ai";
import type {
  CallBackRecord,
  Context,
  ExtractedValue,
  PaymentInstructions,
  Role,
  Severity,
  User,
  VerifiedInstructions,
} from "@clearfile/core";
import type { ClosingDayOwner, FeeLine, OutstandingItem } from "@clearfile/rules";

/** The actor written on audit events that no person caused (the inbox, the reader). */
export const SYSTEM_ACTOR = "system:clearfile";

/** Queue items for mail that belongs to no file use this file id. */
export const UNFILED = "unfiled";

/**
 * Everything the workflows need beyond core's store: what was read, who is chased, which
 * payment instructions are verified. It lives next to the store and is rebuilt by the seed.
 */
export interface WorkflowContext extends Context {
  tenantId: string;
  ledger: Ledger;
}

export interface FieldReading {
  /** What the three reads said, with every candidate kept for the review screen. */
  ai: AiValue;
  /** The same answer as core's contract, after the quote check. */
  value: ExtractedValue;
  /** Set when a person supplied or chose the value. */
  resolvedBy?: { userId: string; at: string; note: string };
}

export interface DocumentReading {
  documentId: string;
  fileId: string;
  /** The AI document kind the reads used (core's kind list is shorter). */
  aiKind: string;
  readAt: string;
  fields: Record<string, FieldReading>;
  reads: ReadOutcome[];
}

export interface DocumentMeta {
  receivedAt: string;
  emailId: string | null;
  /**
   * Set on a PDF a person uploaded: its file name, the AI kind they chose for it (or the kind the
   * assistant found when it was dropped; absent when nobody could tell), and the pages (from 1)
   * whose lines a model transcribed from a picture, so no value on them is auto-accepted. `dropped`
   * marks a document that came in with a stack dropped on a file, whose summary the file shows.
   */
  upload?: { fileName: string; aiKind?: AiKind; scanPages?: number[]; dropped?: true };
  /** Why a person must handle this document instead of the reader (a scan, or the wrong kind). */
  needsPerson?: string;
}

export type InboxOutcome = "attached" | "held" | "needs-person";

export interface InboxRecord {
  emailId: string;
  fromAddress: string;
  subject: string;
  receivedAt: string;
  classification: InboundClassification;
  outcome: InboxOutcome;
  fileId: string | null;
  documentIds: string[];
  queueItemId: string | null;
}

export interface ReviewFlag {
  id: string;
  fileId: string;
  documentId: string;
  code: string;
  severity: Severity;
  owner: Role;
  reason: string;
}

export interface Resolution {
  by: string;
  at: string;
  note: string;
}

export interface Contact {
  name: string;
  email: string;
  /** The user id of the person who typed this contact in, and when. Absent on seeded contacts. */
  enteredBy?: string;
  enteredAt?: string;
}

export type ContactKey =
  "hoa" | "payoffLender" | "lender" | "titlePlant" | "agent" | "buyer" | "manager";

/** Where a file's payment instructions came from and who put them there (never the account number). */
export interface InstructionDetails {
  /** A person typed them in, or a person accepted what the AI read from a wire document. */
  source: "typed" | "wire-document";
  bankName: string | null;
  /** The phone printed on the instructions. For reference only: a call-back never uses it. */
  phoneOnInstructions: string | null;
  /** The user id of the person who typed or accepted them, and when. */
  enteredBy: string;
  enteredAt: string;
  documentId: string | null;
}

/**
 * A keyed fingerprint of routing and the whole account number (see account-fingerprint.ts), kept
 * next to the last four digits. Absent on older and demo data, and on instructions read from a
 * document, which only shows the last four.
 */
export interface Fingerprinted {
  fingerprint?: string;
}

/** Payment instructions for a file's payoff. Only a person can move `requested` to `verified`. */
export interface InstructionsState {
  verified: (VerifiedInstructions & Fingerprinted) | null;
  /** What a document or email now asks us to pay. Null when none has been read. */
  requested: (PaymentInstructions & Fingerprinted) | null;
  /** True from the moment a change is reported until a person verifies it. */
  changePending: boolean;
  changedAt: string | null;
  callBack: CallBackRecord | null;
  releaseApprovalId: string | null;
  /** Who entered the current `requested` instructions. Absent on files saved before this was kept. */
  details?: InstructionDetails | null;
}

export interface ChaseRecord {
  requirementId: string;
  /** 1 first nudge, 2 second request, 3 escalation to the manager. */
  level: 1 | 2 | 3;
  draftId: string;
  createdAt: string;
}

/**
 * Where one drafted message stands as mail. It is made when a person approves the draft (so the
 * exact words they approved are bound to it) and is kept in the saved workspace, so a reload, a
 * second server or a double click all see the same truth.
 *
 * - `approved`: approved, never tried.
 * - `sending`: the idempotency key was saved and the provider was asked. If this is still what is
 *   saved, the answer never came back: treat it as unknown. It is never sent again on its own.
 * - `sent`: the provider accepted it and gave it an id. The only state that counts as sent.
 * - `failed`: the provider said no. Not sent. A person may try again.
 * - `refused`: this app said no before anything left (the address, the words, the right to send).
 * - `unknown`: it may or may not have been sent. A person checks the provider.
 */
export type MailState = "approved" | "sending" | "sent" | "failed" | "refused" | "unknown";

export interface MailRecord {
  draftId: string;
  state: MailState;
  /** A hash of the recipient, subject and body as they were when the approval was given. */
  contentHash: string;
  /** The user id of the person who approved. */
  approvedBy: string;
  /** Who it is addressed to, as drafted. */
  to: string;
  /** How many times the provider was asked. */
  attempts: number;
  /** Saved before the provider is asked; a new one for each attempt after a clean failure. */
  idempotencyKey?: string;
  /** The user id of the person who asked for the send (the one who pressed the button). */
  sentBy?: string;
  /** When the state last changed. */
  at: string;
  /** The provider's id for the message. Set only when it was accepted. */
  providerId?: string;
  /** Plain words for a failure, a refusal or an unknown outcome. */
  reason?: string;
}

export interface Credit {
  id: string;
  label: string;
  cents: number;
  by: string;
  at: string;
}

/** Facts about a file that no document supplies in the demo (they come from the order). */
export interface FileFacts {
  loanNumber: string | null;
  orderNumber: string;
  lenderName: string | null;
  /** The payoff the order expected, in cents. */
  payoffEstimateCents: number | null;
  loanPrincipalCents: number | null;
  /** Annual interest rate in thousandths of a percent: 6.710% is 6710. */
  rateThousandthsPercent: number | null;
  closingDayOwner: ClosingDayOwner;
  taxYear: number;
  /** Fee lines from the Loan Estimate and Closing Disclosure that no document read supplies. */
  feeLines: FeeLine[];
  /** When the borrower received the Closing Disclosure, or null if not yet. */
  cdReceivedOn: string | null;
  credits: Credit[];
  /** Who signed off the settlement and when, or null while it is still open. */
  settlementSignoff: { userId: string; at: string } | null;
  /** The purchase price a person typed in when the file was started by hand, in cents. */
  purchasePriceCents?: number | null;
  /** Who typed `payoffEstimateCents` in, and when. Absent when it came from the order. */
  payoffEnteredBy?: { userId: string; at: string } | null;
}

export interface TrustAccount {
  bankBalanceCents: number;
  bookBalanceCents: number;
  outstandingItems: OutstandingItem[];
  /** One ledger per file, keyed by file id. */
  clientBalancesCents: Record<string, number>;
}

/** A value a person typed or chose in a resale package. The AI's reading is never changed by it. */
export interface ResaleEdit {
  value: string;
  /** The user id of the person who entered it, and when, and why. */
  by: string;
  at: string;
  note: string;
  /** What the value was just before (a trusted value), or null when there was none. */
  was: string | null;
}

/** The resale package read for one file: its text, what two reads found, and what people entered. */
export interface ResaleRecord {
  fileId: string;
  fileName: string;
  readAt: string;
  readBy: string;
  /** One array of text lines per page. A scan's lines are a model's transcript, never the picture. */
  pages: string[][];
  /** Pages (from 1) a model transcribed from a picture: nothing quoted from them is accepted. */
  scanPages: number[];
  reading: ResaleReading;
  /** Values people entered, by path (see resale-facts.ts). */
  edits: Record<string, ResaleEdit>;
}

export interface Ledger {
  /**
   * The resale package of each file, by file id. Absent in workspaces saved before the reader
   * existed, so it is read as empty and created on first use.
   */
  resale?: Record<string, ResaleRecord>;
  readings: Record<string, DocumentReading>;
  docMeta: Record<string, DocumentMeta>;
  inbox: Record<string, InboxRecord>;
  flags: Record<string, ReviewFlag>;
  /** Queue items a person (or the code, when the cause went away) has closed. */
  resolvedQueue: Record<string, Resolution>;
  /** Who a queue item is assigned to, by user id. */
  assignments: Record<string, string>;
  instructions: Record<string, InstructionsState>;
  contacts: Record<string, Partial<Record<ContactKey, Contact>>>;
  chases: Record<string, ChaseRecord[]>;
  /** Mail state by draft id (see {@link MailRecord}). */
  mail: Record<string, MailRecord>;
  facts: Record<string, FileFacts>;
  trust: TrustAccount;
}

export function findUser(ctx: WorkflowContext, role: Role): User | undefined {
  return ctx.store.users.list(ctx.tenantId).find((u) => u.role === role);
}

/** The payment-instructions record for a file, created empty (nothing verified) on first use. */
export function instructionsFor(ctx: WorkflowContext, fileId: string): InstructionsState {
  const existing = ctx.ledger.instructions[fileId];
  if (existing !== undefined) return existing;
  const created: InstructionsState = {
    verified: null,
    requested: null,
    changePending: false,
    changedAt: null,
    callBack: null,
    releaseApprovalId: null,
  };
  ctx.ledger.instructions[fileId] = created;
  return created;
}

/** The newest reading of a given AI document kind on a file, or undefined. */
export function readingOf(
  ctx: WorkflowContext,
  fileId: string,
  aiKind: string,
): DocumentReading | undefined {
  return Object.values(ctx.ledger.readings)
    .filter((r) => r.fileId === fileId && r.aiKind === aiKind)
    .sort((a, b) => (a.readAt < b.readAt ? 1 : a.readAt > b.readAt ? -1 : 0))[0];
}

export function createLedger(): Ledger {
  return {
    readings: {},
    docMeta: {},
    inbox: {},
    flags: {},
    resolvedQueue: {},
    assignments: {},
    instructions: {},
    contacts: {},
    chases: {},
    mail: {},
    facts: {},
    trust: {
      bankBalanceCents: 0,
      bookBalanceCents: 0,
      outstandingItems: [],
      clientBalancesCents: {},
    },
  };
}
