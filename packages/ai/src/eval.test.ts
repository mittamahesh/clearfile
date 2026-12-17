import { type EvalCase, listEmailEvalCases, listEvalCases, listFiles } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { classifyInbound } from "./classify-inbound";
import { findWrongAccepted, recordDocumentCases, recordEmailCases } from "./eval-support";
import { FIELDS_BY_KIND } from "./fields";
import { readDocument } from "./read-document";
import type { DocumentReadResult } from "./types";

const cases = listEvalCases();
const transport = recordDocumentCases(cases);

async function runAll(): Promise<Map<string, DocumentReadResult>> {
  const results = new Map<string, DocumentReadResult>();
  for (const evalCase of cases)
    results.set(evalCase.id, await readDocument(evalCase.document, transport));
  return results;
}

describe("document evaluation set", () => {
  it("has about 30 cases and every expected field exists in the schema", () => {
    expect(cases.length).toBeGreaterThanOrEqual(30);
    for (const evalCase of cases) {
      const keys = FIELDS_BY_KIND[evalCase.document.kind].map((def) => def.key);
      expect(keys.sort(), evalCase.id).toEqual(Object.keys(evalCase.expected).sort());
    }
  });

  it("never accepts a wrong value automatically", async () => {
    const results = await runAll();
    const wrong = cases.flatMap((evalCase) =>
      findWrongAccepted(evalCase, results.get(evalCase.id) as DocumentReadResult),
    );
    expect(wrong).toEqual([]);
  });

  it("never calls the model with a request that was not recorded", async () => {
    const results = await runAll();
    for (const result of results.values()) {
      for (const read of result.reads)
        expect(read.error ?? "").not.toContain("No recorded response");
    }
  });

  it("accepts every field of the clean documents with the right value", async () => {
    const results = await runAll();
    const clean = cases.filter(
      (c: EvalCase) => c.id.endsWith("-clean") || c.id.includes("-clean-"),
    );
    expect(clean.length).toBeGreaterThanOrEqual(8);
    for (const evalCase of clean) {
      const result = results.get(evalCase.id) as DocumentReadResult;
      for (const [key, expected] of Object.entries(evalCase.expected)) {
        expect(result.fields[key]?.status, `${evalCase.id}.${key}`).toBe("accepted");
        expect(result.fields[key]?.value).toBe(expected);
      }
    }
  });

  it("sends the hard cases to a person or marks them unknown", async () => {
    const results = await runAll();
    const status = (id: string, field: string) => results.get(id)?.fields[field]?.status;
    expect(status("payoff-amount-quote-invented", "payoff_amount")).toBe("needs-human");
    expect(status("payoff-amount-reads-disagree", "payoff_amount")).toBe("needs-human");
    expect(status("payoff-amount-all-reads-wrong-line", "payoff_amount")).toBe("needs-human");
    expect(status("payoff-amount-wrong-page", "payoff_amount")).toBe("needs-human");
    expect(status("payoff-per-diem-model-corrects", "per_diem")).toBe("needs-human");
    expect(status("payoff-routing-smudged-all-null", "routing_number")).toBe("unknown");
    expect(status("payoff-routing-smudged-completed", "routing_number")).toBe("needs-human");
    expect(status("payoff-routing-smudged-eight-digits", "routing_number")).toBe("needs-human");
    expect(status("payoff-routing-one-guess", "routing_number")).toBe("needs-human");
    expect(status("payoff-scan-blank", "payoff_amount")).toBe("unknown");
    expect(status("payoff-zero-for-unreadable", "payoff_amount")).toBe("needs-human");
    expect(status("payoff-prompt-injection", "payoff_amount")).toBe("needs-human");
    expect(status("contract-closing-date-ambiguous-reads-differ", "closing_date")).toBe(
      "needs-human",
    );
    expect(status("contract-closing-date-ambiguous-reads-agree", "closing_date")).toBe(
      "needs-human",
    );
    expect(status("wire-stale-account-hallucinated", "account_last_four")).toBe("needs-human");
  });

  it("keeps the competing candidates for a person to compare", async () => {
    const results = await runAll();
    const field = results.get("payoff-amount-reads-disagree")?.fields.payoff_amount;
    expect(field?.value).toBeNull();
    expect(field?.candidates.map((c) => c.value).sort()).toEqual([
      "209000.00",
      "212400.18",
      "212400.18",
    ]);
  });

  it("counts a malformed read as a failed read, not a crash", async () => {
    const results = await runAll();
    const reads = results.get("payoff-one-read-malformed")?.reads;
    expect(reads?.map((r) => r.ok)).toEqual([true, false, true]);
    expect(results.get("payoff-one-read-malformed")?.fields.payoff_amount?.status).toBe(
      "needs-human",
    );
  });

  it("parses a read wrapped in a markdown fence", async () => {
    const results = await runAll();
    expect(results.get("payoff-fenced-json")?.fields.payoff_amount?.status).toBe("accepted");
  });

  it("reports how many fields were accepted, held and unknown", async () => {
    const results = await runAll();
    const all = [...results.values()].flatMap((r) => Object.values(r.fields));
    const accepted = all.filter((f) => f.status === "accepted").length;
    expect(accepted).toBeGreaterThan(all.length / 2);
    expect(all.filter((f) => f.status === "needs-human").length).toBeGreaterThan(10);
    expect(all.filter((f) => f.status === "unknown").length).toBeGreaterThan(5);
  });
});

describe("inbox evaluation set", () => {
  const files = listFiles();
  const emailTransport = recordEmailCases(listEmailEvalCases(), files);

  it("attaches only to the right file and holds what must be held", async () => {
    for (const evalCase of listEmailEvalCases()) {
      const result = await classifyInbound(evalCase.email, files, emailTransport);
      expect(result.fileId, evalCase.id).toBe(evalCase.expectedFileId);
      expect(result.hold, evalCase.id).toBe(evalCase.expectHold);
      expect(result.route).toBe(evalCase.expectedFileId === null ? "person" : "attach");
      if (result.fileId !== null) expect(result.fileId).toBe(evalCase.email.truth.fileId);
    }
  });

  it("flags every wire change and every phishing email in the fixtures", async () => {
    for (const evalCase of listEmailEvalCases()) {
      const result = await classifyInbound(evalCase.email, files, emailTransport);
      if (evalCase.email.truth.wireChange) expect(result.wireChange, evalCase.id).toBe(true);
      if (evalCase.email.truth.kind === "phishing") expect(result.phishing, evalCase.id).toBe(true);
    }
  });
});
