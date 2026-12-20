import { z } from "zod";
import { parseModelJson } from "./json";
import { POLICY_TYPES, type PolicyType } from "./resale-types";
import type { RawAnswer } from "./resale-verify";

// The shape a model answers in, and nothing more. An answer that is not an object of this shape
// makes the whole read fail. A single entry that is badly shaped is dropped: it counts as "not
// read" and can never help a value get accepted.

const NOT_READ: RawAnswer = { value: null, quote: null, page: null };

const answerSchema = z.object({
  value: z.string().nullable().optional(),
  quote: z.string().nullable().optional(),
  page: z.number().int().positive().nullable().optional(),
});

function answerOf(input: unknown): RawAnswer {
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return NOT_READ;
  const value = parsed.data.value?.trim() ? parsed.data.value : null;
  return { value, quote: parsed.data.quote ?? null, page: parsed.data.page ?? null };
}

const documentSchema = z.object({
  kind: z.string(),
  title: z.string().nullable().optional(),
  titleQuote: z.string().nullable().optional(),
  titlePage: z.number().int().positive().nullable().optional(),
  firstPage: z.number().int().positive(),
  lastPage: z.number().int().positive(),
});

const feeSchema = z.object({
  amount: z.unknown().optional(),
  description: z.unknown().optional(),
  payee: z.unknown().optional(),
});
const limitSchema = z.object({ label: z.string(), amount: z.unknown().optional() });
const policySchema = z.object({
  type: z.string(),
  policyNumber: z.unknown().optional(),
  effective: z.unknown().optional(),
  expiry: z.unknown().optional(),
  limits: z.array(z.unknown()).default([]),
});
const partySchema = z.object({
  role: z.enum(["remit-to", "manager"]),
  name: z.unknown().optional(),
  address: z.unknown().optional(),
});

const topSchema = z.object({
  documents: z.array(z.unknown()).default([]),
  certificate: z.record(z.string(), z.unknown()).default({}),
  fees: z.array(z.unknown()).default([]),
  insured: z.unknown().optional(),
  certificateDate: z.unknown().optional(),
  policies: z.array(z.unknown()).default([]),
  parties: z.array(z.unknown()).default([]),
});

export type RawDocument = {
  kind: string;
  title: string;
  titleQuote: string | null;
  titlePage: number | null;
  firstPage: number;
  lastPage: number;
};
export type RawFee = { amount: RawAnswer; description: RawAnswer; payee: RawAnswer };
export type RawPolicy = {
  type: PolicyType;
  policyNumber: RawAnswer;
  effective: RawAnswer;
  expiry: RawAnswer;
  limits: { label: string; amount: RawAnswer }[];
};
export type RawParty = { role: "remit-to" | "manager"; name: RawAnswer; address: RawAnswer };

/** One read's answer after it was checked for shape. Nothing in it is trusted yet. */
export type ResaleAnswer = {
  documents: RawDocument[];
  certificate: Record<string, RawAnswer>;
  fees: RawFee[];
  insured: RawAnswer;
  certificateDate: RawAnswer;
  policies: RawPolicy[];
  parties: RawParty[];
};

/** Entries of a list that have the right shape, each turned into what `build` makes of it. */
function entries<S extends z.ZodType, T>(
  items: unknown[],
  schema: S,
  build: (parsed: z.infer<S>) => T,
): T[] {
  return items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [build(parsed.data)] : [];
  });
}

const isPolicyType = (type: string): type is PolicyType =>
  (POLICY_TYPES as readonly string[]).includes(type);

/** Reads the text a model answered with. Null when it is not one JSON object of the right shape. */
export function parseResaleAnswer(text: string): ResaleAnswer | null {
  const json = parseModelJson(text);
  if (!json.ok) return null;
  const top = topSchema.safeParse(json.value);
  if (!top.success) return null;
  const data = top.data;
  return {
    documents: entries(data.documents, documentSchema, (d) => ({
      kind: d.kind,
      title: d.title?.trim() ?? "",
      titleQuote: d.titleQuote ?? null,
      titlePage: d.titlePage ?? null,
      firstPage: d.firstPage,
      lastPage: d.lastPage,
    })),
    certificate: Object.fromEntries(
      Object.entries(data.certificate).map(([key, value]) => [key, answerOf(value)]),
    ),
    fees: entries(data.fees, feeSchema, (f) => ({
      amount: answerOf(f.amount),
      description: answerOf(f.description),
      payee: answerOf(f.payee),
    })),
    insured: answerOf(data.insured),
    certificateDate: answerOf(data.certificateDate),
    policies: entries(data.policies, policySchema, (p) => ({
      type: isPolicyType(p.type) ? p.type : "other",
      policyNumber: answerOf(p.policyNumber),
      effective: answerOf(p.effective),
      expiry: answerOf(p.expiry),
      limits: entries(p.limits, limitSchema, (l) => ({
        label: l.label,
        amount: answerOf(l.amount),
      })),
    })),
    parties: entries(data.parties, partySchema, (p) => ({
      role: p.role,
      name: answerOf(p.name),
      address: answerOf(p.address),
    })),
  };
}
