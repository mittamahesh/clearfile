import { z } from "zod";
import { FIELDS_BY_KIND, type FieldDef, normaliseValue } from "./fields";
import { addUsage, parseModelJson } from "./json";
import { normaliseText, quoteOnPage, quoteSupports } from "./quote";
import { buildReadRequest, DEFAULT_READ_VARIANTS, type ReadVariant } from "./read-prompts";
import type {
  Candidate,
  DocumentInput,
  DocumentReadResult,
  ExtractedValue,
  ModelTier,
  ModelTransport,
  ModelUsage,
  ReadOutcome,
} from "./types";

export type ReadDocumentOptions = {
  /** Exactly three independent reads. Defaults to three prompt and temperature variants. */
  variants?: readonly ReadVariant[];
  tier?: ModelTier;
};

type RawAnswer = { value: string | null; quote: string | null; page: number | null };

const readSchema = z.object({ fields: z.record(z.string(), z.unknown()) });
const answerSchema = z.object({
  value: z.string().nullable(),
  quote: z.string().nullable().optional(),
  page: z.number().int().nullable().optional(),
});

const NOT_READ: RawAnswer = { value: null, quote: null, page: null };
const NO_USAGE: ModelUsage = { inputTokens: 0, outputTokens: 0 };

type ReadRun = {
  outcome: ReadOutcome;
  answers: Record<string, RawAnswer> | null;
  usage: ModelUsage;
};

function parseAnswers(text: string): Record<string, RawAnswer> | null {
  const json = parseModelJson(text);
  if (!json.ok) return null;
  const top = readSchema.safeParse(json.value);
  if (!top.success) return null;
  const answers: Record<string, RawAnswer> = {};
  for (const [key, raw] of Object.entries(top.data.fields)) {
    const parsed = answerSchema.safeParse(raw);
    // A badly shaped field counts as "not read". It can never help a value get accepted.
    answers[key] = parsed.success
      ? {
          value: parsed.data.value?.trim() ? parsed.data.value : null,
          quote: parsed.data.quote ?? null,
          page: parsed.data.page ?? null,
        }
      : NOT_READ;
  }
  return answers;
}

async function runRead(
  document: DocumentInput,
  transport: ModelTransport,
  variant: ReadVariant,
  readIndex: number,
  tier: ModelTier,
): Promise<ReadRun> {
  const fail = (error: string, usage = NO_USAGE): ReadRun => ({
    outcome: { readIndex, ok: false, error, variant: variant.id },
    answers: null,
    usage,
  });
  try {
    const response = await transport.complete(buildReadRequest(document, variant, tier));
    const answers = parseAnswers(response.text);
    if (!answers)
      return fail("The model answer was not valid JSON in the expected shape.", response.usage);
    return {
      outcome: { readIndex, ok: true, error: null, variant: variant.id },
      answers,
      usage: response.usage,
    };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "The model request failed.");
  }
}

function sameValue(def: FieldDef, a: string, b: string): boolean {
  return def.type === "text" ? normaliseText(a) === normaliseText(b) : a === b;
}

function toCandidate(
  def: FieldDef,
  document: DocumentInput,
  answer: RawAnswer,
  readIndex: number,
): Candidate {
  const raw = (answer.value ?? "").trim();
  const norm = normaliseValue(def.type, raw);
  const value = norm.ok ? norm.value : raw;
  let problem: string | null = null;
  if (!norm.ok) problem = norm.reason;
  else if (answer.quote === null || answer.page === null) problem = "no quote or page was given";
  else if (!quoteOnPage(answer.quote, document, answer.page))
    problem = "the quote is not on the cited page";
  else if (!quoteSupports(def, value, answer.quote))
    problem = "the quote does not prove this value for this field";
  return {
    readIndex,
    value,
    quote: answer.quote,
    page: answer.page,
    verified: problem === null,
    problem,
  };
}

function decide(
  def: FieldDef,
  document: DocumentInput,
  answers: (Record<string, RawAnswer> | null)[],
): ExtractedValue {
  const given = answers.map((read) => read?.[def.key] ?? NOT_READ);
  const candidates = given.flatMap((answer, index) =>
    answer.value === null ? [] : [toCandidate(def, document, answer, index)],
  );
  const base = { field: def.key, value: null, quote: null, page: null, candidates };
  const failedReads = answers.filter((read) => read === null).length;

  if (candidates.length === 0) {
    return {
      ...base,
      status: "unknown",
      reason: "No read found a legible value. A person must supply it.",
    };
  }
  const first = candidates[0] as Candidate;
  const complete = candidates.length === answers.length;
  const allVerified = candidates.every((candidate) => candidate.verified);
  const allAgree = candidates.every((candidate) => sameValue(def, candidate.value, first.value));

  if (complete && allVerified && allAgree) {
    return {
      ...base,
      value: first.value,
      quote: first.quote,
      page: first.page,
      status: "accepted",
      reason: "All reads agree and the quote is on the page.",
    };
  }
  let reason: string;
  if (failedReads > 0) reason = `${failedReads} read(s) failed, so the value cannot be confirmed.`;
  else if (!complete) reason = "Not every read found the value.";
  else if (!allAgree) reason = "The reads disagree.";
  else reason = `The value could not be verified: ${candidates.find((c) => !c.verified)?.problem}.`;
  return { ...base, status: "needs-human", reason };
}

/**
 * Reads a document three independent times and votes per field.
 * A value is accepted only if all three reads agree and each quote is on its cited page and
 * proves the value. Anything else goes to a person with the competing candidates kept.
 * Transport errors and malformed model output make a read fail; they never throw.
 */
export async function readDocument(
  document: DocumentInput,
  transport: ModelTransport,
  options: ReadDocumentOptions = {},
): Promise<DocumentReadResult> {
  const variants = options.variants ?? DEFAULT_READ_VARIANTS;
  if (variants.length !== 3)
    throw new RangeError("readDocument needs exactly three read variants.");
  const tier = options.tier ?? "standard";
  const runs = await Promise.all(
    variants.map((variant, index) => runRead(document, transport, variant, index, tier)),
  );
  const answers = runs.map((run) => run.answers);
  const fields: Record<string, ExtractedValue> = {};
  for (const def of FIELDS_BY_KIND[document.kind]) fields[def.key] = decide(def, document, answers);
  return {
    documentId: document.id,
    kind: document.kind,
    fields,
    reads: runs.map((run) => run.outcome),
    usage: runs.reduce((total, run) => addUsage(total, run.usage), NO_USAGE),
  };
}
