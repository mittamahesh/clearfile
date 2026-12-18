import type { DocumentKind, ExtractedValue } from "./types";

/**
 * Checks that need two fields of the same document. A regular assessment is only a monthly
 * amount when the document says it is charged monthly. An annual amount is never turned into a
 * monthly one: the value is held for a person, and every candidate stays visible.
 */
export function applyCrossChecks(
  kind: DocumentKind,
  fields: Record<string, ExtractedValue>,
): Record<string, ExtractedValue> {
  if (kind !== "hoa-statement") return fields;
  const dues = fields.monthly_dues;
  if (dues?.status !== "accepted") return fields;
  const frequency = fields.assessment_frequency;
  if (frequency?.status === "accepted" && frequency.value === "monthly") return fields;
  const reason =
    frequency?.status === "accepted" && frequency.value !== null
      ? `This amount is charged ${frequency.value}, not monthly. A person must decide what to use.`
      : "The document does not clearly say this amount is charged monthly. A person must confirm how often it is charged.";
  return {
    ...fields,
    monthly_dues: { ...dues, value: null, quote: null, page: null, status: "needs-human", reason },
  };
}
