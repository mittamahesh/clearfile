import type { EmailEvalCase, EvalCase, EvalRead } from "@clearfile/fixtures";
import { buildInboundRequest } from "./classify-inbound";
import type { FileSummary } from "./inbound-types";
import { buildReadRequest, DEFAULT_READ_VARIANTS } from "./read-prompts";
import { RecordedTransport } from "./recorded-transport";
import type { DocumentReadResult } from "./types";

export function readToText(read: EvalRead): string {
  return "raw" in read ? read.raw : JSON.stringify({ fields: read.fields });
}

/** Records the three hand-written reads of every case under the request the pipeline will send. */
export function recordDocumentCases(cases: readonly EvalCase[]): RecordedTransport {
  const transport = new RecordedTransport();
  for (const evalCase of cases) {
    evalCase.reads.forEach((read, slot) => {
      const variant = DEFAULT_READ_VARIANTS[slot];
      if (!variant) throw new Error("Only three read slots exist.");
      transport.record(buildReadRequest(evalCase.document, variant), readToText(read));
    });
  }
  return transport;
}

export function recordEmailCases(
  cases: readonly EmailEvalCase[],
  files: readonly FileSummary[],
): RecordedTransport {
  const transport = new RecordedTransport();
  for (const evalCase of cases) {
    transport.record(buildInboundRequest(evalCase.email, files), evalCase.modelAnswer);
  }
  return transport;
}

export type WrongAccepted = {
  caseId: string;
  field: string;
  accepted: string;
  expected: string | null;
};

/** The headline rule: any accepted value that differs from the truth, or any value where truth is unknown. */
export function findWrongAccepted(evalCase: EvalCase, result: DocumentReadResult): WrongAccepted[] {
  return Object.values(result.fields)
    .filter((field) => field.status === "accepted")
    .filter((field) => field.value !== (evalCase.expected[field.field] ?? null))
    .map((field) => ({
      caseId: evalCase.id,
      field: field.field,
      accepted: field.value ?? "",
      expected: evalCase.expected[field.field] ?? null,
    }));
}
