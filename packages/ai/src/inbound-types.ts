export type InboundEmail = {
  id: string;
  from: { name: string; address: string };
  subject: string;
  body: string;
};

/** The few facts about a file that matching needs. */
export type FileSummary = {
  id: string;
  propertyAddress: string;
  parties: readonly string[];
  lender: string | null;
  loanNumber: string | null;
  orderNumber?: string;
};

export type InboundCategory =
  "payoff" | "wire-instructions" | "hoa" | "tax" | "contract" | "general" | "unknown";

export type MatchCandidate = { fileId: string; score: number; reasons: string[] };

/**
 * The only thing the inbox agent returns: a classification.
 * There is deliberately no send, reply, forward or approve field. The agent can say where
 * an email belongs and what is wrong with it. A person or a later, gated step acts on that.
 */
export type InboundClassification = {
  emailId: string;
  /** Set only when the email is attached to a file. Null means a person decides. */
  fileId: string | null;
  confidence: number;
  reasons: string[];
  category: InboundCategory;
  phishing: boolean;
  wireChange: boolean;
  /** True when the email must be held: phishing or changed payment instructions. */
  hold: boolean;
  route: "attach" | "person";
  summary: string;
  /** The best matches found, for a person to choose from when the route is "person". */
  candidates: MatchCandidate[];
  modelOk: boolean;
};
