// Helpers for the lien search evaluation cases. Every name, number and address is made up.
import { type FieldAnswer, makeCase } from "./eval-helpers";
import type { DocumentFixture, DocumentKind, EvalCase, EvalReadField } from "./types";

/** A correct answer for every field of one document: the value, its real quote and its page. */
export type Gold = Record<string, EvalReadField>;

export const ans = (value: string, quote: string, page = 1): EvalReadField => ({
  value,
  quote,
  page,
});

export function doc(
  id: string,
  kind: DocumentKind,
  title: string,
  pages: string[][],
): DocumentFixture {
  return {
    id,
    fileId: null,
    kind,
    title,
    pages: pages.map((lines, index) => ({ page: index + 1, lines })),
  };
}

/** The document with each listed line replaced by the given lines (none removes it). */
export function swap(lines: string[], changes: Record<string, string[]>): string[] {
  return lines.flatMap((line) => changes[line] ?? [line]);
}

/** The values of a gold set, as the truth of a case. */
export function truthOf(gold: Gold): Record<string, string | null> {
  return Object.fromEntries(Object.entries(gold).map(([key, read]) => [key, read.value]));
}

export type LienCaseInput = {
  id: string;
  note: string;
  document: DocumentFixture;
  gold: Gold;
  /** Fields where the truth differs from the gold, or is unknown (null). */
  truth?: Record<string, string | null>;
  /** Answers every read gives instead of the gold. */
  reads?: Record<string, FieldAnswer>;
  /** Answers one read gives instead. */
  overrides?: Partial<Record<0 | 1 | 2, Record<string, FieldAnswer>>>;
};

/** A case where every read is correct (the gold) except for the deviations listed. */
export function lienCase(input: LienCaseInput): EvalCase {
  return makeCase({
    id: input.id,
    note: input.note,
    document: input.document,
    expected: { ...truthOf(input.gold), ...input.truth },
    everyRead: { ...input.gold, ...input.reads },
    ...(input.overrides ? { overrides: input.overrides } : {}),
  });
}
