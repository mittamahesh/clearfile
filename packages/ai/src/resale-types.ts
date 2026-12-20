import type { ExtractedValue, ModelUsage, ReadOutcome } from "./types";

// What the resale package reader hands back. Every value is an ExtractedValue like the rest of the
// AI layer: a trusted value only when both reads agree and the quote is on the cited page, and
// otherwise "needs-human" or "unknown" with the competing candidates kept. Nothing here decides
// anything: the checks that use these values live in packages/workflows.

/** The seven attachments the Texas resale certificate form asks for. */
export const REQUIRED_ATTACHMENTS = [
  "restrictions",
  "rules",
  "bylaws",
  "balance-sheet",
  "budget",
  "insurance-certificate",
  "governmental-notices",
] as const;

export type AttachmentKind = (typeof REQUIRED_ATTACHMENTS)[number];

/** What a part of the package is. "other" is anything that is none of the known kinds. */
export type PackageDocumentKind = "resale-certificate" | AttachmentKind | "other";

export const ATTACHMENT_LABELS: Record<AttachmentKind, string> = {
  restrictions: "Restrictions (declaration or covenants)",
  rules: "Rules and regulations",
  bylaws: "Bylaws",
  "balance-sheet": "Balance sheet",
  budget: "Budget",
  "insurance-certificate": "Insurance certificate",
  "governmental-notices": "Governmental notices",
};

/** One part of the package (the form, an attachment) and where its title was seen. */
export type PackageDocument = {
  id: string;
  kind: PackageDocumentKind;
  title: string;
  titlePage: number;
  /** The printed title line the model quoted. It is checked against the cited page. */
  titleQuote: string;
  firstPage: number;
  lastPage: number;
  /** How many of the two reads found it, with a title that really is on the page. */
  confirmedBy: number;
};

export type ResaleFee = {
  id: string;
  amount: ExtractedValue;
  description: ExtractedValue;
  payee: ExtractedValue;
};

export const POLICY_TYPES = [
  "general-liability",
  "property",
  "umbrella",
  "workers-compensation",
  "automobile",
  "directors-and-officers",
  "crime-fidelity",
  "flood",
  "other",
] as const;

export type PolicyType = (typeof POLICY_TYPES)[number];

export const POLICY_LABELS: Record<PolicyType, string> = {
  "general-liability": "General liability",
  property: "Property",
  umbrella: "Umbrella or excess",
  "workers-compensation": "Workers' compensation",
  automobile: "Automobile",
  "directors-and-officers": "Directors and officers",
  "crime-fidelity": "Crime or fidelity",
  flood: "Flood",
  other: "Other coverage",
};

export type ResaleLimit = { label: string; amount: ExtractedValue };

export type ResalePolicy = {
  id: string;
  type: PolicyType;
  policyNumber: ExtractedValue;
  effective: ExtractedValue;
  expiry: ExtractedValue;
  limits: ResaleLimit[];
};

/** A name and an address printed in the package that says who gets paid or who manages. */
export type ResaleParty = {
  id: string;
  role: "remit-to" | "manager";
  name: ExtractedValue;
  address: ExtractedValue;
};

export type ResaleReading = {
  /** The certificate items by key (see RESALE_FIELDS). */
  certificate: Record<string, ExtractedValue>;
  fees: ResaleFee[];
  insured: ExtractedValue;
  certificateDate: ExtractedValue;
  policies: ResalePolicy[];
  parties: ResaleParty[];
  documents: PackageDocument[];
  reads: ReadOutcome[];
  usage: ModelUsage;
};
