// Plain, structurally simple shapes. Core's contracts are not merged yet, so these are
// deliberately small and easy to map later. Everything here is synthetic.

export type DocumentKind =
  | "payoff-letter"
  | "commitment"
  | "wire-instructions"
  | "hoa-statement"
  | "tax-bill"
  | "recording-fees"
  | "purchase-contract"
  | "lien-search-report"
  | "municipal-search-response"
  | "assessor-record";

export type TenantFixture = { id: string; name: string };

export type FileFixture = {
  id: string;
  tenantId: string;
  propertyAddress: string;
  parties: string[];
  lender: string | null;
  loanNumber: string | null;
  orderNumber: string;
  closingDate: string;
  notes: string;
};

export type DocumentPageFixture = { page: number; lines: string[] };

export type DocumentFixture = {
  id: string;
  fileId: string | null;
  kind: DocumentKind;
  title: string;
  pages: DocumentPageFixture[];
};

export type EmailTruth = "belongs" | "ambiguous" | "phishing" | "unrelated";

export type EmailFixture = {
  id: string;
  threadId: string | null;
  from: { name: string; address: string };
  to: string[];
  subject: string;
  body: string;
  receivedAt: string;
  attachmentDocumentIds: string[];
  /** What a careful person would conclude. Used by tests and the evaluation set. */
  truth: { kind: EmailTruth; fileId: string | null; wireChange: boolean };
};

/** A hand-written model answer for one field, as the model would return it. */
export type EvalReadField = { value: string | null; quote: string | null; page: number | null };

/** One of the three independent reads: a map of field to answer, or raw text (for malformed output). */
export type EvalRead = { fields: Record<string, EvalReadField> } | { raw: string };

export type EvalCase = {
  id: string;
  note: string;
  document: DocumentFixture;
  /** Truth per field. `null` means the document does not legibly contain it (unknown is correct). */
  expected: Record<string, string | null>;
  /** Exactly three hand-written reads, some deliberately wrong. */
  reads: [EvalRead, EvalRead, EvalRead];
};

export type EmailEvalCase = {
  id: string;
  email: EmailFixture;
  /** Hand-written model answer for the inbox read (raw JSON text). */
  modelAnswer: string;
  /** Where a careful person would send it: a file id, or null for "a person decides". */
  expectedFileId: string | null;
  expectHold: boolean;
};

/**
 * A document-type check case. `document.kind` is the kind it was uploaded as; the model answer
 * says what it really is.
 */
export type KindEvalCase = {
  id: string;
  note: string;
  document: DocumentFixture;
  /** Hand-written model answer to "what kind of document is this" (raw JSON text). */
  modelAnswer: string;
  /** The note a person should see, or null when the document is the kind it was uploaded as. */
  expectedNote: string | null;
};
