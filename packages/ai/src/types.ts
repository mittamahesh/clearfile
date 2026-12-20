// Contracts for the AI layer. Model-agnostic: everything goes through a ModelTransport.
// Nothing in this package can send, approve or release anything. It reads and drafts.

export type ModelTier = "standard" | "hard";

export type ImageMediaType = "image/png" | "image/jpeg";

/** One piece of a message. An image is base64 text with its media type. */
export type ContentPart =
  { type: "text"; text: string } | { type: "image"; mediaType: ImageMediaType; data: string };

/** A plain string is the same as one text part. Images are only allowed in user messages. */
export type ModelMessage = { role: "user" | "assistant"; content: string | ContentPart[] };

export type ModelRequest = {
  system: string;
  messages: ModelMessage[];
  temperature: number;
  maxTokens: number;
  /** "json" asks for one JSON object as the whole answer. The prompt carries the schema. */
  output: "text" | "json";
  /** Which model class to use. The live transport maps a tier to a configured model id. */
  tier: ModelTier;
};

export type ModelUsage = { inputTokens: number; outputTokens: number };

export type ModelResponse = { text: string; usage: ModelUsage };

export interface ModelTransport {
  complete(request: ModelRequest): Promise<ModelResponse>;
}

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

/**
 * "text" (the default) means the lines came from the PDF's own text layer. "scan" means they were
 * transcribed by a model from a picture of the page, so a person must confirm any value taken from them.
 */
export type PageSource = "text" | "scan";

export type DocumentPage = { page: number; lines: readonly string[]; source?: PageSource };

/** A document as pages of text lines. Real PDFs are turned into this by the docs package. */
export type DocumentInput = {
  id: string;
  kind: DocumentKind;
  pages: readonly DocumentPage[];
};

export type ValueStatus = "accepted" | "needs-human" | "unknown";

/** What one read said for one field, kept so a person can compare the reads. */
export type Candidate = {
  readIndex: number;
  /** The value as normalised, or as the model wrote it when it was not a valid shape. */
  value: string;
  quote: string | null;
  page: number | null;
  /** True only if the shape is valid, the quote is on the cited page and the quote supports the value. */
  verified: boolean;
  problem: string | null;
  /**
   * The page's own text for the quote, set only when the page's letters are spaced apart and the
   * quote is on it once spacing is ignored. A person compares this with the page.
   */
  onPage?: string;
};

export type ExtractedValue = {
  field: string;
  /** The trusted value. Null unless status is "accepted". Never zero, never a guess. */
  value: string | null;
  quote: string | null;
  page: number | null;
  status: ValueStatus;
  /** Every non-empty answer from the reads, including the ones that lost. */
  candidates: Candidate[];
  reason: string;
};

export type ReadOutcome = { readIndex: number; ok: boolean; error: string | null; variant: string };

/** What the document-type check found when it did not match what was expected. */
export type DocumentTypeMismatch = {
  expected: DocumentKind;
  /** "other" is a document that is none of the known kinds. "unchecked" means the check failed. */
  found: DocumentKind | "other" | "unchecked";
  /** Plain English for a person, for example "This looks like a payoff request form, not a payoff letter". */
  note: string;
  /** For "unchecked": why the check failed. */
  failure?: "too-long" | "cut-off" | "timed-out" | "not-understood" | "service";
};

export type DocumentReadResult = {
  documentId: string;
  kind: DocumentKind;
  fields: Record<string, ExtractedValue>;
  reads: ReadOutcome[];
  usage: ModelUsage;
  /** Set only when the document-type check ran and the document is not the expected kind. */
  documentTypeMismatch?: DocumentTypeMismatch;
};
