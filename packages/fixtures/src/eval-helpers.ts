import { LABELS, type PayoffParams, payoffLetter } from "./builders";
import { formatDate, formatMoney } from "./format";
import type { DocumentFixture, EvalCase, EvalRead, EvalReadField } from "./types";

type FieldKey = keyof typeof LABELS;
type Slot = 0 | 1 | 2;
export type FieldAnswer = EvalReadField | null;

export const NOT_READ: EvalReadField = { value: null, quote: null, page: null };

/** Finds the line that starts with the label of `key` and returns it as a quote and page. */
export function quoteFor(
  document: DocumentFixture,
  key: FieldKey,
): { quote: string; page: number } {
  const label = LABELS[key];
  for (const page of document.pages) {
    const line = page.lines.find((candidate) => candidate.startsWith(label));
    if (line) return { quote: line, page: page.page };
  }
  throw new Error(`Document ${document.id} has no line for ${key}`);
}

/** A correct-looking answer: the value with the real line it sits on. */
export function answer(document: DocumentFixture, key: FieldKey, value: string): EvalReadField {
  return { value, ...quoteFor(document, key) };
}

export type CaseInput = {
  id: string;
  note: string;
  document: DocumentFixture;
  expected: Record<string, string | null>;
  /** Replaces answers in all three reads. `null` means the model reported "not readable". */
  everyRead?: Record<string, FieldAnswer>;
  /** Replaces answers in one read only. */
  overrides?: Partial<Record<Slot, Record<string, FieldAnswer>>>;
  /** Replaces a whole read with raw text, or wraps it in a markdown fence. */
  raw?: Partial<Record<Slot, string | "fenced">>;
};

function baseFields(input: CaseInput): Record<string, EvalReadField> {
  const fields: Record<string, EvalReadField> = {};
  for (const [key, value] of Object.entries(input.expected)) {
    // An answer given for every read replaces this one, so the document needs no label line for it.
    if (input.everyRead && key in input.everyRead) continue;
    fields[key] = value === null ? NOT_READ : answer(input.document, key as FieldKey, value);
  }
  return fields;
}

function applyAnswers(
  fields: Record<string, EvalReadField>,
  changes: Record<string, FieldAnswer> | undefined,
): void {
  for (const [key, value] of Object.entries(changes ?? {})) fields[key] = value ?? NOT_READ;
}

/** Builds three hand-written reads: correct by default, with the listed deviations applied. */
export function makeCase(input: CaseInput): EvalCase {
  const reads = ([0, 1, 2] as const).map((slot): EvalRead => {
    const fields = baseFields(input);
    applyAnswers(fields, input.everyRead);
    applyAnswers(fields, input.overrides?.[slot]);
    const raw = input.raw?.[slot];
    if (raw === undefined) return { fields };
    return { raw: raw === "fenced" ? `\`\`\`json\n${JSON.stringify({ fields })}\n\`\`\`` : raw };
  });
  return {
    id: input.id,
    note: input.note,
    document: input.document,
    expected: input.expected,
    reads: reads as EvalCase["reads"],
  };
}

export function payoffExpected(p: PayoffParams): Record<string, string | null> {
  return {
    payoff_amount: p.payoff,
    per_diem: p.perDiem,
    good_through_date: p.goodThrough,
    payee_name: p.servicer,
    routing_number: p.routing,
    account_last_four: p.accountEnding,
    loan_number: p.loan,
  };
}

/** Builds a payoff letter and the truth that goes with it. */
export function payoffCaseBase(p: PayoffParams): {
  document: DocumentFixture;
  expected: Record<string, string | null>;
} {
  return { document: payoffLetter(p), expected: payoffExpected(p) };
}

export { formatDate, formatMoney };
