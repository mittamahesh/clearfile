import { canonicalMoney } from "./fields";
import { normaliseText, quoteOnPage } from "./quote";
import { decideValue } from "./resale-decide";
import type { RawDocument, RawFee, RawParty, RawPolicy } from "./resale-schema";
import type {
  PackageDocument,
  PackageDocumentKind,
  ResaleFee,
  ResaleLimit,
  ResaleParty,
  ResalePolicy,
} from "./resale-types";
import type { PagesOnly, RawAnswer, ValueSpec } from "./resale-verify";
import type { ExtractedValue } from "./types";

// Putting the lists of two reads together: the parts of the package, the fees, the policies and the
// names and addresses. An entry is matched across the reads by what it is (a key); every value of
// it is then decided like any other value, so an entry only one read found goes to a person.

const NOT_READ: RawAnswer = { value: null, quote: null, page: null };
const letters = (text: string | null): string =>
  normaliseText(text ?? "").replace(/[^a-z0-9]/g, "");

/** Groups the entries of each read by key. A key that repeats within a read gets a count. */
function groupByKey<T>(
  reads: readonly (readonly T[])[],
  keyOf: (item: T) => string,
): Map<string, (T | null)[]> {
  const groups = new Map<string, (T | null)[]>();
  reads.forEach((items, readIndex) => {
    const seen = new Map<string, number>();
    for (const item of items) {
      const base = keyOf(item);
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      const key = `${base}#${count}`;
      const slots = groups.get(key) ?? reads.map(() => null);
      slots[readIndex] = item;
      groups.set(key, slots);
    }
  });
  return groups;
}

const decide = (
  key: string,
  spec: ValueSpec,
  slots: (RawAnswer | null)[],
  failed: number,
  document: PagesOnly,
): ExtractedValue => decideValue(key, spec, slots, failed, document);

// ----- The parts of the package -----

const DOCUMENT_CUES: Record<Exclude<PackageDocumentKind, "other">, RegExp> = {
  "resale-certificate": /resale certificate|subdivision information/i,
  restrictions: /restrictions|declaration|covenants|CC&R/i,
  rules: /rules|regulations/i,
  bylaws: /by-?laws/i,
  "balance-sheet": /balance sheet|statement of financial position/i,
  budget: /budget/i,
  "insurance-certificate":
    /certificate of (?:liability |property )?insurance|evidence of (?:property )?insurance|acord/i,
  "governmental-notices": /notice|violation|citation|governmental/i,
};

function isKnownKind(kind: string): kind is Exclude<PackageDocumentKind, "other"> {
  return Object.hasOwn(DOCUMENT_CUES, kind);
}

/**
 * A part of the package counts as seen only when its title line is on the page the model cited and
 * the title says what the part is. The model's say-so is not enough.
 */
function titleChecked(
  raw: RawDocument,
  document: PagesOnly,
): raw is RawDocument & {
  kind: Exclude<PackageDocumentKind, "other">;
  titleQuote: string;
  titlePage: number;
} {
  const { titleQuote, titlePage } = raw;
  if (!isKnownKind(raw.kind) || titleQuote === null || titlePage === null) return false;
  return DOCUMENT_CUES[raw.kind].test(titleQuote) && quoteOnPage(titleQuote, document, titlePage);
}

export function mergeDocuments(
  reads: readonly (readonly RawDocument[])[],
  document: PagesOnly,
): PackageDocument[] {
  const groups = groupByKey(
    reads.map((items) => items.filter((item) => titleChecked(item, document))),
    (item) => `${item.kind}|${item.titlePage}`,
  );
  const last = document.pages.length;
  const out: PackageDocument[] = [];
  for (const slots of groups.values()) {
    const found = slots.filter((slot) => slot !== null);
    const first = found[0];
    if (first === undefined || !titleChecked(first, document)) continue;
    const firstPage = Math.min(Math.max(1, first.firstPage), last);
    out.push({
      id: `part-${out.length + 1}`,
      kind: first.kind as PackageDocumentKind,
      title: first.title === "" ? first.titleQuote : first.title,
      titlePage: first.titlePage,
      titleQuote: first.titleQuote,
      firstPage,
      lastPage: Math.max(firstPage, Math.min(first.lastPage, last)),
      confirmedBy: found.length,
    });
  }
  return out;
}

// ----- Fees -----

const MONEY: ValueSpec = { type: "money" };
const TEXT: ValueSpec = { type: "text" };

function feeKey(fee: RawFee): string {
  const amount = canonicalMoney(fee.amount.value ?? "");
  const page = fee.amount.page ?? fee.description.page ?? 0;
  return `${page}|${amount ?? letters(fee.description.value)}`;
}

export function mergeFees(
  reads: readonly (readonly RawFee[])[],
  failed: number,
  document: PagesOnly,
): ResaleFee[] {
  return [...groupByKey(reads, feeKey).values()].map((slots, index) => ({
    id: `fee-${index + 1}`,
    amount: decide(
      "amount",
      MONEY,
      slots.map((s) => s?.amount ?? null),
      failed,
      document,
    ),
    description: decide(
      "description",
      TEXT,
      slots.map((s) => s?.description ?? null),
      failed,
      document,
    ),
    payee: decide(
      "payee",
      TEXT,
      slots.map((s) => s?.payee ?? null),
      failed,
      document,
    ),
  }));
}

// ----- Insurance policies -----

export const POLICY_SPECS = {
  policyNumber: { type: "text", cues: [/policy|number|no\.?|#/i] },
  effective: { type: "date", datePlace: "first", cues: [/eff|start|inception/i] },
  expiry: { type: "date", datePlace: "second", cues: [/exp|end|through/i] },
} as const satisfies Record<string, ValueSpec>;

const policyKey = (policy: RawPolicy): string =>
  `${policy.type}|${letters(policy.policyNumber.value)}`;

function mergeLimits(
  slots: (RawPolicy | null)[],
  failed: number,
  document: PagesOnly,
): ResaleLimit[] {
  const groups = groupByKey(
    slots.map((policy) => policy?.limits ?? []),
    (limit) => letters(limit.label),
  );
  return [...groups.values()].map((limits) => ({
    label: limits.find((limit) => limit !== null)?.label ?? "",
    amount: decide(
      "limit",
      MONEY,
      limits.map((limit) => limit?.amount ?? null),
      failed,
      document,
    ),
  }));
}

export function mergePolicies(
  reads: readonly (readonly RawPolicy[])[],
  failed: number,
  document: PagesOnly,
): ResalePolicy[] {
  return [...groupByKey(reads, policyKey).values()].map((slots, index) => {
    const part = (pick: (policy: RawPolicy) => RawAnswer): (RawAnswer | null)[] =>
      slots.map((slot) => (slot === null ? null : pick(slot)));
    return {
      id: `policy-${index + 1}`,
      type: slots.find((slot) => slot !== null)?.type ?? "other",
      policyNumber: decide(
        "policy_number",
        POLICY_SPECS.policyNumber,
        part((p) => p.policyNumber),
        failed,
        document,
      ),
      effective: decide(
        "effective",
        POLICY_SPECS.effective,
        part((p) => p.effective),
        failed,
        document,
      ),
      expiry: decide(
        "expiry",
        POLICY_SPECS.expiry,
        part((p) => p.expiry),
        failed,
        document,
      ),
      limits: mergeLimits(slots, failed, document),
    };
  });
}

// ----- Names and addresses -----

export function mergeParties(
  reads: readonly (readonly RawParty[])[],
  failed: number,
  document: PagesOnly,
): ResaleParty[] {
  const keyOf = (party: RawParty): string =>
    `${party.role}|${party.name.page ?? party.address.page ?? 0}`;
  return [...groupByKey(reads, keyOf).values()].map((slots, index) => ({
    id: `party-${index + 1}`,
    role: slots.find((slot) => slot !== null)?.role ?? "remit-to",
    name: decide(
      "name",
      TEXT,
      slots.map((s) => s?.name ?? NOT_READ),
      failed,
      document,
    ),
    address: decide(
      "address",
      TEXT,
      slots.map((s) => s?.address ?? NOT_READ),
      failed,
      document,
    ),
  }));
}
