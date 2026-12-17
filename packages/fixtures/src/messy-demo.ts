import { DOCUMENTS } from "./documents";
import { EMAILS } from "./emails";
import { FILES, TENANT } from "./tenant-and-files";

/** One step of the demo story, tied to the fixtures that drive it. */
export type DemoStep = {
  /** The step number in the demo story, or "extra" for odd cases that are not in the story. */
  step: number | "extra";
  title: string;
  fileId: string;
  documentIds: string[];
  emailIds: string[];
};

export const DEMO_STEPS: DemoStep[] = [
  {
    step: 1,
    title: "The 310 Birch Ln contract arrives. The closing date is ambiguous, so a person chooses.",
    fileId: "file-310-birch",
    documentIds: ["doc-contract-birch", "doc-commitment-birch"],
    emailIds: ["email-birch-contract"],
  },
  {
    step: 3,
    title: "The 123 Maple St payoff is $1,900.18 above the estimate and expires a day early.",
    fileId: "file-123-maple",
    documentIds: ["doc-payoff-maple"],
    emailIds: ["email-maple-payoff"],
  },
  {
    step: 5,
    title: "A wire change arrives by email. It is held and the money gate stays locked.",
    fileId: "file-123-maple",
    documentIds: ["doc-wire-maple-original", "doc-wire-maple-changed"],
    emailIds: ["email-maple-wire-change", "email-phishing-verify"],
  },
  {
    step: 6,
    title: "48 Oak Ave: recording fees are $6.00 over the 10% limit.",
    fileId: "file-48-oak",
    documentIds: ["doc-fees-oak", "doc-hoa-oak", "doc-tax-oak"],
    emailIds: ["email-oak-hoa", "email-oak-tax"],
  },
  {
    step: "extra",
    title: "Odd cases: an inconsistent per diem, a smudged routing number and an ambiguous email.",
    fileId: "file-77-elm",
    documentIds: ["doc-payoff-elm", "doc-payoff-cedar"],
    emailIds: ["email-elm-payoff", "email-cedar-payoff-by-loan", "email-ambiguous-payoffs"],
  },
];

export const MESSY_DEMO = {
  tenant: TENANT,
  files: FILES,
  documents: DOCUMENTS,
  emails: EMAILS,
  steps: DEMO_STEPS,
};
