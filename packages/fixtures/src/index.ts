import { DOCUMENTS } from "./documents";
import { EMAILS } from "./emails";
import { EMAIL_EVAL_CASES } from "./eval-emails";
import { KIND_EVAL_CASES } from "./eval-kinds";
import { LAYOUT_EVAL_CASES } from "./eval-layouts";
import { ASSESSOR_EVAL_CASES } from "./eval-liens-assessor";
import { ASSESSOR_LAYOUT_EVAL_CASES } from "./eval-liens-assessor-layouts";
import { MUNICIPAL_EVAL_CASES } from "./eval-liens-municipal";
import { MUNICIPAL_LAYOUT_EVAL_CASES } from "./eval-liens-municipal-layouts";
import { REPORT_EVAL_CASES } from "./eval-liens-report";
import { REPORT_LAYOUT_EVAL_CASES } from "./eval-liens-report-layouts";
import { OTHER_EVAL_CASES } from "./eval-other";
import { PAYOFF_EVAL_CASES } from "./eval-payoff";
import { FILES, TENANT } from "./tenant-and-files";
import type {
  DocumentFixture,
  EmailEvalCase,
  EmailFixture,
  EvalCase,
  FileFixture,
  KindEvalCase,
  TenantFixture,
} from "./types";

export {
  asPastedText,
  CONTRACT_ALDER_SMUDGED,
  CONTRACT_HAWTHORN,
  CONTRACT_WILLOW,
  LIVE_CONTRACTS,
} from "./live-contracts";
export type { DemoStep } from "./messy-demo";
export { DEMO_STEPS, MESSY_DEMO } from "./messy-demo";
export type { ResalePackage, ResalePackageOptions, ResalePackagePart } from "./resale-package";
export {
  buildResalePackage,
  resalePackageAnswer,
  SAMPLE_ASSOCIATION,
  SAMPLE_MANAGER,
  SAMPLE_MANAGER_ADDRESS,
  SAMPLE_OTHER_MANAGER,
  SAMPLE_OTHER_PAYMENT_ADDRESS,
  SAMPLE_PAYMENT_ADDRESS,
  SAMPLE_PROPERTY,
} from "./resale-package";
export type { SampleDocument, SampleFileSet } from "./sample-file";
export { buildSampleFile, plusDays, SAMPLE_ADDRESS, SAMPLE_ORDER_PREFIX } from "./sample-file";
export type {
  DocumentFixture,
  DocumentKind,
  DocumentPageFixture,
  EmailEvalCase,
  EmailFixture,
  EmailTruth,
  EvalCase,
  EvalRead,
  EvalReadField,
  FileFixture,
  KindEvalCase,
  TenantFixture,
} from "./types";

export function getTenant(): TenantFixture {
  return TENANT;
}

export function listFiles(): FileFixture[] {
  return FILES;
}

export function getFile(id: string): FileFixture {
  const found = FILES.find((file) => file.id === id);
  if (!found) throw new Error(`Unknown file fixture: ${id}`);
  return found;
}

export function listDocuments(): DocumentFixture[] {
  return DOCUMENTS;
}

export function getDocument(id: string): DocumentFixture {
  const found = DOCUMENTS.find((document) => document.id === id);
  if (!found) throw new Error(`Unknown document fixture: ${id}`);
  return found;
}

export function listDocumentsForFile(fileId: string): DocumentFixture[] {
  return DOCUMENTS.filter((document) => document.fileId === fileId);
}

export function listEmails(): EmailFixture[] {
  return EMAILS;
}

export function getEmail(id: string): EmailFixture {
  const found = EMAILS.find((email) => email.id === id);
  if (!found) throw new Error(`Unknown email fixture: ${id}`);
  return found;
}

export function listEmailsInThread(threadId: string): EmailFixture[] {
  return EMAILS.filter((email) => email.threadId === threadId);
}

/** About 45 synthetic documents with known answers and three hand-written reads each. */
export function listEvalCases(): EvalCase[] {
  return [
    ...PAYOFF_EVAL_CASES,
    ...OTHER_EVAL_CASES,
    ...LAYOUT_EVAL_CASES,
    ...REPORT_EVAL_CASES,
    ...MUNICIPAL_EVAL_CASES,
    ...ASSESSOR_EVAL_CASES,
    ...REPORT_LAYOUT_EVAL_CASES,
    ...MUNICIPAL_LAYOUT_EVAL_CASES,
    ...ASSESSOR_LAYOUT_EVAL_CASES,
  ];
}

/** Documents uploaded as one kind that are really another, with a hand-written type check answer. */
export function listKindEvalCases(): KindEvalCase[] {
  return KIND_EVAL_CASES;
}

/** Inbox cases with hand-written model answers, some deliberately wrong. */
export function listEmailEvalCases(): EmailEvalCase[] {
  return EMAIL_EVAL_CASES;
}
