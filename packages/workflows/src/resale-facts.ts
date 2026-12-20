import {
  type Candidate,
  type ExtractedValue,
  type PackageDocument,
  type PolicyType,
  RESALE_FIELDS,
} from "@clearfile/ai";
import type { ResaleEdit, ResaleRecord } from "./state";

// What a person sees and what the checks use: the AI's reading with the values people entered laid
// over it. `value` is set only for a value that two reads agreed on with a quote on its page, or
// that a person entered. Everything else is null, and the checks treat null as "not known".

export type FactState = "accepted" | "entered" | "needs-person" | "unknown";

export type Fact = {
  /** Where a person's entry goes: "cert.first_refusal", "fee.fee-1.amount", "policy.policy-2.expiry". */
  path: string;
  label: string;
  value: string | null;
  state: FactState;
  quote: string | null;
  page: number | null;
  reason: string;
  /** What each read said, kept so a person can compare. */
  candidates: Candidate[];
  entry: ResaleEdit | null;
};

export type FeeFact = { id: string; amount: Fact; description: Fact; payee: Fact };
export type PolicyFact = {
  id: string;
  type: PolicyType;
  policyNumber: Fact;
  effective: Fact;
  expiry: Fact;
  limits: { label: string; amount: Fact }[];
};
export type PartyFact = { id: string; role: "remit-to" | "manager"; name: Fact; address: Fact };

export type ResaleFacts = {
  certificate: Record<string, Fact>;
  fees: FeeFact[];
  insured: Fact;
  certificateDate: Fact;
  policies: PolicyFact[];
  parties: PartyFact[];
  documents: PackageDocument[];
};

function factOf(
  path: string,
  label: string,
  ai: ExtractedValue,
  edits: Record<string, ResaleEdit>,
): Fact {
  const entry = edits[path] ?? null;
  if (entry !== null) {
    return {
      path,
      label,
      value: entry.value,
      state: "entered",
      quote: null,
      page: null,
      reason: "Entered by a person.",
      candidates: ai.candidates,
      entry,
    };
  }
  const state: FactState =
    ai.status === "accepted"
      ? "accepted"
      : ai.status === "needs-human"
        ? "needs-person"
        : "unknown";
  return {
    path,
    label,
    value: ai.status === "accepted" ? ai.value : null,
    state,
    quote: ai.quote,
    page: ai.page,
    reason: ai.reason,
    candidates: ai.candidates,
    entry: null,
  };
}

/** The reading with every entry laid over it. Nothing is changed in either. */
export function buildFacts(record: Pick<ResaleRecord, "reading" | "edits">): ResaleFacts {
  const { reading, edits } = record;
  const at = (path: string, label: string, ai: ExtractedValue): Fact =>
    factOf(path, label, ai, edits);
  return {
    certificate: Object.fromEntries(
      RESALE_FIELDS.map((field) => [
        field.key,
        at(
          `cert.${field.key}`,
          field.label,
          reading.certificate[field.key] ?? emptyValue(field.key),
        ),
      ]),
    ),
    fees: reading.fees.map((fee) => ({
      id: fee.id,
      amount: at(`fee.${fee.id}.amount`, "Amount", fee.amount),
      description: at(`fee.${fee.id}.description`, "What it is for", fee.description),
      payee: at(`fee.${fee.id}.payee`, "Payable to", fee.payee),
    })),
    insured: at("insured", "Insured", reading.insured),
    certificateDate: at("certificateDate", "Certificate date", reading.certificateDate),
    policies: reading.policies.map((policy) => ({
      id: policy.id,
      type: policy.type,
      policyNumber: at(`policy.${policy.id}.policyNumber`, "Policy number", policy.policyNumber),
      effective: at(`policy.${policy.id}.effective`, "Starts", policy.effective),
      expiry: at(`policy.${policy.id}.expiry`, "Ends", policy.expiry),
      limits: policy.limits.map((limit, index) => ({
        label: limit.label,
        amount: at(`policy.${policy.id}.limit${index}`, limit.label, limit.amount),
      })),
    })),
    parties: reading.parties.map((party) => ({
      id: party.id,
      role: party.role,
      name: at(`party.${party.id}.name`, "Name", party.name),
      address: at(`party.${party.id}.address`, "Address", party.address),
    })),
    documents: reading.documents,
  };
}

/** A value that was never read at all (a certificate read from an older saved workspace). */
function emptyValue(field: string): ExtractedValue {
  return {
    field,
    value: null,
    quote: null,
    page: null,
    status: "unknown",
    candidates: [],
    reason: "This item was not read.",
  };
}

/** Every fact a person may enter, flat, by path. Limits are shown but not entered. */
export function editableFacts(facts: ResaleFacts): Fact[] {
  return [
    ...Object.values(facts.certificate),
    facts.insured,
    facts.certificateDate,
    ...facts.fees.flatMap((fee) => [fee.amount, fee.description, fee.payee]),
    ...facts.policies.flatMap((policy) => [policy.policyNumber, policy.effective, policy.expiry]),
    ...facts.parties.flatMap((party) => [party.name, party.address]),
  ];
}
