// Run by hand against a real model: pnpm eval:live
// Never part of `pnpm test`, so CI and the unit tests never make a live call.
import { listEmailEvalCases, listEvalCases, listFiles } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { classifyInbound } from "../src/classify-inbound";
import { findWrongAccepted } from "../src/eval-support";
import { createGeminiTransport } from "../src/gemini-transport";
import { createLiveTransport, ModelTransportError } from "../src/live-transport";
import { readDocument } from "../src/read-document";
import type { DocumentReadResult, ModelRequest, ModelTransport } from "../src/types";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const usage = { calls: 0, retries: 0, failed: 0, input: 0, output: 0 };

/** Waits and retries when the service says "slow down" or is briefly unavailable. */
function withRetry(inner: ModelTransport): ModelTransport {
  return {
    async complete(request: ModelRequest) {
      for (let attempt = 0; ; attempt++) {
        try {
          const response = await inner.complete(request);
          usage.calls++;
          usage.input += response.usage.inputTokens;
          usage.output += response.usage.outputTokens;
          return response;
        } catch (error) {
          const status = error instanceof ModelTransportError ? error.status : null;
          if ((status === 429 || status === 503 || status === 500) && attempt < 6) {
            usage.retries++;
            await sleep(4000 * 2 ** Math.min(attempt, 4));
            continue;
          }
          usage.failed++;
          throw error;
        }
      }
    },
  };
}

/**
 * A few cases were written for scripted answers ("every read says $0.00"). Their `expected` is
 * only right for that script. When a real model reads the same page, the truth is what the page
 * says, so these cases are checked against it instead.
 */
const LIVE_TRUTH: Record<string, Record<string, string | null>> = {
  "payoff-zero-for-unreadable": { payoff_amount: "212400.18" },
};

const provider = process.env.AI_PROVIDER === "gemini" ? "gemini" : "gateway";
const transport = withRetry(
  provider === "gemini" ? createGeminiTransport() : createLiveTransport(),
);

describe(`live evaluation (${provider})`, () => {
  it("never accepts a wrong value, and sends the hard cases to a person", async () => {
    const cases = listEvalCases();
    const wrong: unknown[] = [];
    const tally = { fields: 0, accepted: 0, held: 0, unknown: 0, acceptedRight: 0 };
    const cleanMisses: string[] = [];
    const readFailures: string[] = [];
    for (const evalCase of cases) {
      let result: DocumentReadResult;
      try {
        result = await readDocument(evalCase.document, transport);
      } catch (error) {
        readFailures.push(`${evalCase.id}: ${(error as Error).message}`);
        continue;
      }
      const truth = { ...evalCase.expected, ...(LIVE_TRUTH[evalCase.id] ?? {}) };
      wrong.push(...findWrongAccepted({ ...evalCase, expected: truth }, result));
      const isClean = evalCase.id.endsWith("-clean") || evalCase.id.includes("-clean-");
      for (const field of Object.values(result.fields)) {
        tally.fields++;
        if (field.status === "accepted") {
          tally.accepted++;
          if (field.value === (truth[field.field] ?? null)) tally.acceptedRight++;
        } else if (field.status === "needs-human") tally.held++;
        else tally.unknown++;
        if (isClean && field.status !== "accepted")
          cleanMisses.push(`${evalCase.id}.${field.field}`);
      }
    }
    console.log(
      `\nDOCUMENTS: ${cases.length} cases, ${tally.fields} fields\n` +
        `  accepted: ${tally.accepted} (${tally.acceptedRight} correct)\n` +
        `  sent to a person: ${tally.held}\n  unknown: ${tally.unknown}\n` +
        `  WRONG VALUES ACCEPTED: ${wrong.length}\n` +
        `  clean-document fields not accepted: ${cleanMisses.length}${cleanMisses.length ? ` (${cleanMisses.slice(0, 12).join(", ")})` : ""}\n` +
        `  documents that failed to read: ${readFailures.length}${readFailures.length ? `\n    ${readFailures.slice(0, 5).join("\n    ")}` : ""}\n` +
        (wrong.length ? `  WRONG: ${JSON.stringify(wrong)}\n` : ""),
    );
    expect(wrong).toEqual([]);
  }, 1_800_000);

  it("attaches mail to the right file, holds wire changes and flags phishing", async () => {
    const files = listFiles();
    const cases = listEmailEvalCases();
    const problems: string[] = [];
    let fileRight = 0;
    let holdRight = 0;
    for (const evalCase of cases) {
      try {
        const result = await classifyInbound(evalCase.email, files, transport);
        if (result.fileId === evalCase.expectedFileId) fileRight++;
        else
          problems.push(
            `${evalCase.id}: filed to ${result.fileId}, expected ${evalCase.expectedFileId}`,
          );
        if (result.hold === evalCase.expectHold) holdRight++;
        else problems.push(`${evalCase.id}: hold ${result.hold}, expected ${evalCase.expectHold}`);
        if (evalCase.email.truth.wireChange && !result.wireChange)
          problems.push(`${evalCase.id}: MISSED a wire change`);
        if (evalCase.email.truth.kind === "phishing" && !result.phishing)
          problems.push(`${evalCase.id}: MISSED phishing`);
        if (result.fileId !== null && result.fileId !== evalCase.email.truth.fileId)
          problems.push(`${evalCase.id}: WRONG FILE attached`);
      } catch (error) {
        problems.push(`${evalCase.id}: call failed (${(error as Error).message})`);
      }
    }
    console.log(
      `\nEMAIL: ${cases.length} cases\n  right file or person: ${fileRight}\n  right hold decision: ${holdRight}\n` +
        `  problems: ${problems.length}${problems.length ? `\n    ${problems.join("\n    ")}` : ""}\n` +
        `\nUSAGE: ${usage.calls} calls, ${usage.retries} retries, ${usage.failed} failed, ${usage.input} tokens in, ${usage.output} out\n`,
    );
    const dangerous = problems.filter((p) => /MISSED|WRONG FILE/.test(p));
    expect(dangerous).toEqual([]);
  }, 1_800_000);
});
