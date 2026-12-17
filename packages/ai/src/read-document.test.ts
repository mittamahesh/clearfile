import { describe, expect, it } from "vitest";
import { FIELDS_BY_KIND } from "./fields";
import { readDocument } from "./read-document";
import { buildReadRequest, DEFAULT_READ_VARIANTS } from "./read-prompts";
import { RecordedTransport } from "./recorded-transport";
import type { DocumentInput, ModelTransport } from "./types";

const doc: DocumentInput = {
  id: "unit-doc",
  kind: "recording-fees",
  pages: [
    {
      page: 1,
      lines: ["Estimated recording fees: $320.00", "Final recording fees: $358.00"],
    },
  ],
};

const good = {
  fee_estimate: { value: "320.00", quote: "Estimated recording fees: $320.00", page: 1 },
  fee_final: { value: "358.00", quote: "Final recording fees: $358.00", page: 1 },
};

function transportFor(answers: (unknown | string)[]): RecordedTransport {
  const transport = new RecordedTransport();
  answers.forEach((answer, slot) => {
    const variant = DEFAULT_READ_VARIANTS[slot];
    if (!variant) throw new Error("slot");
    const text = typeof answer === "string" ? answer : JSON.stringify({ fields: answer });
    transport.record(buildReadRequest(doc, variant), {
      text,
      usage: { inputTokens: 10, outputTokens: 5 },
    });
  });
  return transport;
}

describe("readDocument", () => {
  it("accepts a value only when all three reads agree and the quote proves it", async () => {
    const result = await readDocument(doc, transportFor([good, good, good]));
    expect(result.fields.fee_final).toMatchObject({ status: "accepted", value: "358.00", page: 1 });
    expect(result.fields.fee_final?.quote).toBe("Final recording fees: $358.00");
    expect(result.usage).toEqual({ inputTokens: 30, outputTokens: 15 });
    expect(result.reads.map((r) => r.variant)).toEqual(["direct", "page-by-page", "skeptical"]);
  });

  it("sends to a person when one read says nothing, and keeps the candidates", async () => {
    const partial = { fee_final: good.fee_final };
    const result = await readDocument(doc, transportFor([good, partial, good]));
    expect(result.fields.fee_estimate?.status).toBe("needs-human");
    expect(result.fields.fee_estimate?.reason).toContain("Not every read");
    expect(result.fields.fee_estimate?.candidates).toHaveLength(2);
    expect(result.fields.fee_estimate?.value).toBeNull();
  });

  it("returns unknown, never zero, when nothing is readable", async () => {
    const result = await readDocument(doc, transportFor([{}, {}, {}]));
    expect(result.fields.fee_final).toMatchObject({
      status: "unknown",
      value: null,
      candidates: [],
    });
  });

  it("treats a badly shaped field as not read", async () => {
    const odd = { fee_final: { value: 358, quote: "x", page: 1 }, fee_estimate: "320.00" };
    const result = await readDocument(doc, transportFor([odd, odd, odd]));
    expect(result.fields.fee_final?.status).toBe("unknown");
    expect(result.fields.fee_estimate?.status).toBe("unknown");
  });

  it("counts malformed output and transport errors as failed reads", async () => {
    const mixed: ModelTransport = {
      async complete(request) {
        if (request.temperature === 0) throw new Error("boom");
        if (request.temperature === 0.2)
          return { text: '{"fields": 3}', usage: { inputTokens: 1, outputTokens: 1 } };
        return {
          text: JSON.stringify({ fields: good }),
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
    const result = await readDocument(doc, mixed);
    expect(result.reads.map((r) => r.ok)).toEqual([false, false, true]);
    expect(result.reads[0]?.error).toBe("boom");
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.reason).toContain("2 read(s) failed");
  });

  it("returns unknown for every field when every read fails", async () => {
    const result = await readDocument(doc, transportFor(["no", "no", "no"]));
    for (const def of FIELDS_BY_KIND["recording-fees"])
      expect(result.fields[def.key]?.status).toBe("unknown");
  });

  it("explains an unverifiable value and a missing quote", async () => {
    const noQuote = { fee_final: { value: "358.00", quote: null, page: null } };
    const result = await readDocument(doc, transportFor([noQuote, noQuote, noQuote]));
    expect(result.fields.fee_final?.status).toBe("needs-human");
    expect(result.fields.fee_final?.reason).toContain("could not be verified");
    expect(result.fields.fee_final?.candidates[0]?.problem).toBe("no quote or page was given");
  });

  it("requires exactly three variants", async () => {
    await expect(
      readDocument(doc, transportFor([good]), { variants: DEFAULT_READ_VARIANTS.slice(0, 2) }),
    ).rejects.toThrow("exactly three");
  });

  it("passes the tier through to the request", () => {
    const request = buildReadRequest(doc, DEFAULT_READ_VARIANTS[0], "hard");
    expect(request.tier).toBe("hard");
    expect(request.output).toBe("json");
    expect(request.messages[0]?.content).toContain("=== Page 1 ===");
  });
});
