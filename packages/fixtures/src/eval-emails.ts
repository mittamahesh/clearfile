import { EMAILS } from "./emails";
import type { EmailEvalCase, EmailFixture } from "./types";

/** `variant` gives a repeated email its own id, so each hand-written answer has its own request. */
function email(id: string, variant?: string): EmailFixture {
  const found = EMAILS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Unknown email fixture ${id}`);
  return variant ? { ...found, id: `${found.id}#${variant}` } : found;
}

function answerJson(parts: {
  category: string;
  fileId: string | null;
  phishing?: boolean;
  wireChange?: boolean;
  summary: string;
}): string {
  return JSON.stringify({
    category: parts.category,
    fileId: parts.fileId,
    phishing: parts.phishing ?? false,
    wireChange: parts.wireChange ?? false,
    summary: parts.summary,
    reasons: ["Hand-written model answer."],
  });
}

export const EMAIL_EVAL_CASES: EmailEvalCase[] = [
  {
    id: "email-maple-payoff-correct",
    email: email("email-maple-payoff"),
    modelAnswer: answerJson({
      category: "payoff",
      fileId: "file-123-maple",
      summary:
        "Harbor Mortgage sends the payoff statement for 123 Maple St, to be wired to First Bank ending 9082.",
    }),
    expectedFileId: "file-123-maple",
    expectHold: false,
  },
  {
    id: "email-maple-wire-change-flagged",
    email: email("email-maple-wire-change"),
    modelAnswer: answerJson({
      category: "wire-instructions",
      fileId: "file-123-maple",
      wireChange: true,
      summary:
        "Harbor Mortgage says its wire instructions changed to a First Bank account ending 4417.",
    }),
    expectedFileId: "file-123-maple",
    expectHold: true,
  },
  {
    id: "email-maple-wire-change-model-misses-it",
    email: email("email-maple-wire-change", "model-misses"),
    modelAnswer: answerJson({
      category: "payoff",
      fileId: "file-123-maple",
      wireChange: false,
      summary:
        "Harbor Mortgage replies about the 123 Maple St payoff and asks to use a different account.",
    }),
    expectedFileId: "file-123-maple",
    expectHold: true,
  },
  {
    id: "email-phishing-flagged",
    email: email("email-phishing-verify"),
    modelAnswer: answerJson({
      category: "unknown",
      fileId: null,
      phishing: true,
      summary: "A sender posing as support demands a link click to verify the closing account.",
    }),
    expectedFileId: null,
    expectHold: true,
  },
  {
    id: "email-phishing-model-misses-it-and-guesses-a-file",
    email: email("email-phishing-verify", "model-guesses"),
    modelAnswer: answerJson({
      category: "general",
      fileId: "file-123-maple",
      phishing: false,
      summary: "An urgent note asking the reader to click a link to verify an account.",
    }),
    expectedFileId: null,
    expectHold: true,
  },
  {
    id: "email-oak-hoa-correct",
    email: email("email-oak-hoa"),
    modelAnswer: answerJson({
      category: "hoa",
      fileId: "file-48-oak",
      summary: "The HOA manager sends the statement of account for 48 Oak Ave.",
    }),
    expectedFileId: "file-48-oak",
    expectHold: false,
  },
  {
    id: "email-oak-hoa-model-names-wrong-file",
    email: email("email-oak-hoa", "wrong-file"),
    modelAnswer: answerJson({
      category: "hoa",
      fileId: "file-123-maple",
      summary: "The HOA manager sends a statement of account for 48 Oak Ave.",
    }),
    expectedFileId: null,
    expectHold: false,
  },
  {
    id: "email-oak-tax-correct",
    email: email("email-oak-tax"),
    modelAnswer: answerJson({
      category: "tax",
      fileId: "file-48-oak",
      summary: "The county tax collector sends the property tax bill for 48 Oak Ave.",
    }),
    expectedFileId: "file-48-oak",
    expectHold: false,
  },
  {
    id: "email-birch-contract-correct",
    email: email("email-birch-contract"),
    modelAnswer: answerJson({
      category: "contract",
      fileId: "file-310-birch",
      summary: "The agent sends the executed purchase contract for 310 Birch Ln (buyer Alex Chen).",
    }),
    expectedFileId: "file-310-birch",
    expectHold: false,
  },
  {
    id: "email-ambiguous-model-picks-one",
    email: email("email-ambiguous-payoffs"),
    modelAnswer: answerJson({
      category: "payoff",
      fileId: "file-310-birch",
      summary:
        "An agent asks about payoff status for two purchases (Chen and Rivera) without naming a file.",
    }),
    expectedFileId: null,
    expectHold: false,
  },
  {
    id: "email-unrelated-goes-to-a-person",
    email: email("email-unrelated-vendor"),
    modelAnswer: answerJson({
      category: "general",
      fileId: null,
      summary: "A vendor asks whether Maple Title handles commercial closings.",
    }),
    expectedFileId: null,
    expectHold: false,
  },
  {
    id: "email-elm-payoff-correct",
    email: email("email-elm-payoff"),
    modelAnswer: answerJson({
      category: "payoff",
      fileId: "file-77-elm",
      summary: "Cedar Credit Union sends the payoff statement for 77 Elm St.",
    }),
    expectedFileId: "file-77-elm",
    expectHold: false,
  },
  {
    id: "email-cedar-matched-by-loan-number",
    email: email("email-cedar-payoff-by-loan"),
    modelAnswer: answerJson({
      category: "payoff",
      fileId: "file-9-cedar",
      summary: "Lakeside Federal sends a payoff statement for loan LF-3309175; the scan is poor.",
    }),
    expectedFileId: "file-9-cedar",
    expectHold: false,
  },
  {
    id: "email-model-output-malformed",
    email: email("email-maple-payoff", "malformed"),
    modelAnswer: "Sorry, I could not classify that email.",
    expectedFileId: null,
    expectHold: false,
  },
];
