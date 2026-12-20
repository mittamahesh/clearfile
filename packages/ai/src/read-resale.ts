import { addUsage } from "./json";
import { decideValue } from "./resale-decide";
import { RESALE_FIELDS } from "./resale-fields";
import { mergeDocuments, mergeFees, mergeParties, mergePolicies } from "./resale-lists";
import { buildResaleRequest, RESALE_VARIANTS, type ResaleVariant } from "./resale-prompts";
import { parseResaleAnswer, type ResaleAnswer } from "./resale-schema";
import type { ResaleReading } from "./resale-types";
import type { RawAnswer, ValueSpec } from "./resale-verify";
import type { DocumentPage, ModelTransport, ModelUsage, ReadOutcome } from "./types";

export type ResalePackageInput = { id: string; pages: readonly DocumentPage[] };

export type ReadResaleOptions = {
  /** Exactly two independent reads. Defaults to a standard and a stronger model. */
  variants?: readonly ResaleVariant[];
};

const NO_USAGE: ModelUsage = { inputTokens: 0, outputTokens: 0 };
const INSURED: ValueSpec = { type: "text", cues: [/insured/i] };
const CERTIFICATE_DATE: ValueSpec = { type: "date", cues: [/date|issued/i] };

type Run = { outcome: ReadOutcome; answer: ResaleAnswer | null; usage: ModelUsage };

async function runRead(
  input: ResalePackageInput,
  transport: ModelTransport,
  variant: ResaleVariant,
  readIndex: number,
): Promise<Run> {
  const fail = (error: string, usage = NO_USAGE): Run => ({
    outcome: { readIndex, ok: false, error, variant: variant.id },
    answer: null,
    usage,
  });
  try {
    const response = await transport.complete(buildResaleRequest(input, variant));
    const answer = parseResaleAnswer(response.text);
    if (answer === null) {
      return fail("The model answer was not valid JSON in the expected shape.", response.usage);
    }
    return {
      outcome: { readIndex, ok: true, error: null, variant: variant.id },
      answer,
      usage: response.usage,
    };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "The model request failed.");
  }
}

/**
 * Reads a resale package twice and puts the answers together. A value is accepted only when both
 * reads give it, agree, and each quote is on its cited page and proves it; a checkbox only when the
 * quote shows one clearly checked box. Everything else goes to a person with the candidates kept.
 * A value from a scanned page is never accepted. Transport errors and malformed answers make a
 * read fail; they never throw. Nothing here decides anything about the package: it only reads.
 */
export async function readResalePackage(
  input: ResalePackageInput,
  transport: ModelTransport,
  options: ReadResaleOptions = {},
): Promise<ResaleReading> {
  const variants = options.variants ?? RESALE_VARIANTS;
  if (variants.length !== 2) throw new RangeError("readResalePackage needs exactly two reads.");
  const runs = await Promise.all(
    variants.map((variant, index) => runRead(input, transport, variant, index)),
  );
  const failed = runs.filter((run) => run.answer === null).length;
  const answers = runs.map((run) => run.answer);
  const each = <T>(pick: (answer: ResaleAnswer) => T[]): T[][] =>
    answers.map((answer) => (answer === null ? [] : pick(answer)));
  const one = (spec: ValueSpec, key: string, pick: (a: ResaleAnswer) => RawAnswer | null) =>
    decideValue(
      key,
      spec,
      answers.map((a) => (a === null ? null : pick(a))),
      failed,
      input,
    );

  const certificate = Object.fromEntries(
    RESALE_FIELDS.map((field) => [
      field.key,
      one(
        { type: field.type, cues: field.cues },
        field.key,
        (a) => a.certificate[field.key] ?? null,
      ),
    ]),
  );
  return {
    certificate,
    fees: mergeFees(
      each((a) => a.fees),
      failed,
      input,
    ),
    insured: one(INSURED, "insured", (a) => a.insured),
    certificateDate: one(CERTIFICATE_DATE, "certificate_date", (a) => a.certificateDate),
    policies: mergePolicies(
      each((a) => a.policies),
      failed,
      input,
    ),
    parties: mergeParties(
      each((a) => a.parties),
      failed,
      input,
    ),
    documents: mergeDocuments(
      each((a) => a.documents),
      input,
    ),
    reads: runs.map((run) => run.outcome),
    usage: runs.reduce((total, run) => addUsage(total, run.usage), NO_USAGE),
  };
}
