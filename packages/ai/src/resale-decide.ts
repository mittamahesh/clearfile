import { normaliseText } from "./quote";
import {
  type CheckedAnswer,
  checkAnswer,
  type PagesOnly,
  type RawAnswer,
  type ValueSpec,
} from "./resale-verify";
import { SCAN_REASON } from "./scan-rule";
import type { Candidate, ExtractedValue } from "./types";

/** What every read said for one value, by read. Null: that read did not give this value. */
export type PerRead = (RawAnswer | null)[];

const letters = (text: string): string => normaliseText(text).replace(/[^a-z0-9$@.]/g, "");

function sameValue(spec: ValueSpec, a: string, b: string): boolean {
  return spec.type === "text" ? letters(a) === letters(b) : a === b;
}

const asCandidate = (checked: CheckedAnswer, readIndex: number): Candidate => ({
  readIndex,
  value: checked.value,
  quote: checked.quote,
  page: checked.page,
  verified: checked.verified,
  problem: checked.problem,
  ...(checked.onPage === null ? {} : { onPage: checked.onPage }),
});

/**
 * Decides one value from the reads. It is accepted only if every read gave it, every read agrees,
 * and every quote is on its cited page and proves it. A value read from a scanned page, a value
 * only some reads found, and a value the reads disagree on all go to a person with every
 * candidate kept. A value no read found is unknown, never zero and never a guess.
 */
export function decideValue(
  key: string,
  spec: ValueSpec,
  answers: PerRead,
  failedReads: number,
  document: PagesOnly,
): ExtractedValue {
  const checked = answers.map((answer, index) =>
    answer?.value?.trim() ? { index, result: checkAnswer(spec, answer, document) } : null,
  );
  const found = checked.filter((entry) => entry !== null);
  const candidates = found.map((entry) => asCandidate(entry.result, entry.index));
  const base = { field: key, value: null, quote: null, page: null, candidates };
  if (found.length === 0) {
    return {
      ...base,
      status: "unknown",
      reason:
        failedReads > 0
          ? `${failedReads} read(s) failed, so nothing was read. A person must supply it.`
          : "No read found a legible value. A person must supply it.",
    };
  }
  const first = found[0]?.result as CheckedAnswer;
  const complete = found.length === answers.length;
  const verified = found.every((entry) => entry.result.verified);
  const agree = found.every((entry) => sameValue(spec, entry.result.value, first.value));
  if (complete && verified && agree) {
    if (found.some((entry) => entry.result.fromScan)) {
      return { ...base, status: "needs-human", reason: SCAN_REASON };
    }
    return {
      ...base,
      value: first.value,
      quote: first.quote,
      page: first.page,
      status: "accepted",
      reason: "Both reads agree and the quote is on the page.",
    };
  }
  let reason: string;
  if (failedReads > 0) reason = `${failedReads} read(s) failed, so the value cannot be confirmed.`;
  else if (!complete) reason = "Not every read found the value.";
  else if (!agree) reason = "The reads disagree.";
  else
    reason = `The value could not be verified: ${found.find((e) => !e.result.verified)?.result.problem}.`;
  return { ...base, status: "needs-human", reason };
}
