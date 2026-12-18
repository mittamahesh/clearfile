import { describe, expect, it } from "vitest";
import { buildKindRequest } from "./classify-document-kind";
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

function scripted(doc: DocumentInput, answers: unknown[]) {
  const transport = new RecordedTransport();
  answers.forEach((answer, slot) => {
    const variant = DEFAULT_READ_VARIANTS[slot];
    if (!variant) throw new Error("slot");
    transport.record(buildReadRequest(doc, variant), JSON.stringify({ fields: answer }));
  });
  return transport;
}

describe("regular assessment and how often it is charged", () => {
  const hoa: DocumentInput = {
    id: "hoa-unit",
    kind: "hoa-statement",
    pages: [
      {
        page: 1,
        lines: [
          "Sample Pines Homeowners Association",
          "Regular assessment: $225.00",
          "Frequency: Annually",
          "Total balance due: $225.00",
          "Pay to: Sample Pines HOA",
        ],
      },
    ],
  };
  const dues = { value: "225.00", quote: "Regular assessment: $225.00", page: 1 };
  const reads = (frequency: unknown) => ({
    monthly_dues: dues,
    assessment_frequency: frequency,
    balance_due: { value: "225.00", quote: "Total balance due: $225.00", page: 1 },
    payee_name: { value: "Sample Pines HOA", quote: "Pay to: Sample Pines HOA", page: 1 },
  });
  const run = (frequency: unknown) => {
    const answer = reads(frequency);
    return readDocument(hoa, scripted(hoa, [answer, answer, answer]));
  };

  it("holds an annual amount, says so, and keeps the candidates", async () => {
    const result = await run({ value: "Annually", quote: "Frequency: Annually", page: 1 });
    expect(result.fields.assessment_frequency).toMatchObject({
      status: "accepted",
      value: "annually",
    });
    expect(result.fields.monthly_dues).toMatchObject({
      status: "needs-human",
      value: null,
      reason: expect.stringContaining("This amount is charged annually, not monthly"),
    });
    expect(result.fields.monthly_dues?.candidates).toHaveLength(3);
    expect(result.fields.balance_due?.status).toBe("accepted");
  });

  it("holds the amount when the frequency is not stated or the model says unknown", async () => {
    for (const frequency of [{ value: null, quote: null, page: null }, { value: "unknown" }]) {
      const result = await run(frequency);
      expect(result.fields.assessment_frequency?.status).toBe("unknown");
      expect(result.fields.monthly_dues?.status).toBe("needs-human");
      expect(result.fields.monthly_dues?.reason).toContain("does not clearly say");
    }
  });

  it("holds the amount when the reads disagree about the frequency", async () => {
    const monthly = reads({ value: "monthly", quote: "Regular assessment: $225.00", page: 1 });
    const annual = reads({ value: "annually", quote: "Frequency: Annually", page: 1 });
    const result = await readDocument(hoa, scripted(hoa, [monthly, annual, annual]));
    expect(result.fields.assessment_frequency?.status).toBe("needs-human");
    expect(result.fields.monthly_dues?.status).toBe("needs-human");
  });

  it("accepts the amount when the document says monthly", async () => {
    const monthlyDoc: DocumentInput = {
      ...hoa,
      pages: [{ page: 1, lines: ["Regular monthly assessment: $54.19"] }],
    };
    const answer = {
      monthly_dues: { value: "54.19", quote: "Regular monthly assessment: $54.19", page: 1 },
      assessment_frequency: {
        value: "Monthly",
        quote: "Regular monthly assessment: $54.19",
        page: 1,
      },
    };
    const result = await readDocument(monthlyDoc, scripted(monthlyDoc, [answer, answer, answer]));
    expect(result.fields.monthly_dues).toMatchObject({ status: "accepted", value: "54.19" });
    expect(result.fields.assessment_frequency?.value).toBe("monthly");
  });

  it("lists the choices in the request", () => {
    const request = buildReadRequest(hoa, DEFAULT_READ_VARIANTS[0]);
    expect(request.messages[0]?.content).toContain(
      "choices: monthly, quarterly, semi-annually, annually",
    );
    expect(request.system).toContain("Never turn an annual or quarterly amount into a monthly one");
  });
});

describe("a date shown several ways", () => {
  const bill: DocumentInput = {
    id: "tax-unit",
    kind: "tax-bill",
    pages: [
      {
        page: 1,
        lines: [
          "Parcel number: PN-1",
          "Combined taxes and assessments: $4,000.00",
          "If Postmarked By   Nov 30, 2026   $4,000.00",
          "Dec 31, 2026   $4,040.00",
        ],
      },
    ],
  };
  const answer = {
    parcel_number: { value: "PN-1", quote: "Parcel number: PN-1", page: 1 },
    tax_amount: { value: "4000.00", quote: "Combined taxes and assessments: $4,000.00", page: 1 },
    due_date: { value: "2026-11-30", quote: "If Postmarked By   Nov 30, 2026", page: 1 },
  };

  it("holds the due date with a plain reason and keeps every candidate", async () => {
    const result = await readDocument(bill, scripted(bill, [answer, answer, answer]));
    expect(result.fields.due_date).toMatchObject({
      status: "needs-human",
      value: null,
      reason: "The document shows several dates. Choose the one that applies.",
    });
    expect(result.fields.due_date?.candidates).toHaveLength(3);
    expect(result.fields.tax_amount?.status).toBe("accepted");
  });

  it("holds a due date whose quote itself holds several dates", async () => {
    const wide = {
      ...answer,
      due_date: { value: "2026-11-30", quote: "Nov 30, 2026   $4,000.00\nDec 31, 2026", page: 1 },
    };
    const result = await readDocument(bill, scripted(bill, [wide, wide, wide]));
    expect(result.fields.due_date?.reason).toContain("several dates");
  });

  it("accepts a due date that is the only one", async () => {
    const single: DocumentInput = {
      ...bill,
      pages: [{ page: 1, lines: ["Parcel number: PN-1", "Due date: December 31, 2026"] }],
    };
    const one = {
      due_date: { value: "2026-12-31", quote: "Due date: December 31, 2026", page: 1 },
    };
    const result = await readDocument(single, scripted(single, [one, one, one]));
    expect(result.fields.due_date).toMatchObject({ status: "accepted", value: "2026-12-31" });
  });
});

describe("the document type check", () => {
  const form: DocumentInput = {
    id: "form-unit",
    kind: "payoff-letter",
    pages: [
      {
        page: 1,
        lines: [
          "Payoff authorization: please quote a payoff good through Dec 28, 2026",
          "Total payoff amount: $100.00",
        ],
      },
    ],
  };
  const reads = {
    good_through_date: {
      value: "2026-12-28",
      quote: "Payoff authorization: please quote a payoff good through Dec 28, 2026",
      page: 1,
    },
  };
  const withCheck = (answer: string) => {
    const transport = scripted(form, [reads, reads, reads]);
    transport.record(buildKindRequest(form), {
      text: answer,
      usage: { inputTokens: 7, outputTokens: 3 },
    });
    return transport;
  };

  it("does not run the check unless asked, and then reads as before", async () => {
    const transport = withCheck(
      JSON.stringify({ kind: "other", description: "payoff request form" }),
    );
    const result = await readDocument(form, transport);
    expect(result.documentTypeMismatch).toBeUndefined();
    expect(result.fields.good_through_date?.status).toBe("accepted");
    expect(transport.calls).toHaveLength(3);
  });

  it("stops at a request form: every field unknown, no reads, the check's usage kept", async () => {
    const transport = withCheck(
      JSON.stringify({ kind: "other", description: "Payoff request form" }),
    );
    const result = await readDocument(form, transport, { checkKind: true });
    expect(result.documentTypeMismatch).toEqual({
      expected: "payoff-letter",
      found: "other",
      note: "This looks like a payoff request form, not a payoff letter",
    });
    expect(result.reads).toEqual([]);
    expect(transport.calls).toHaveLength(1);
    expect(result.usage).toEqual({ inputTokens: 7, outputTokens: 3 });
    expect(Object.keys(result.fields).sort()).toEqual(
      FIELDS_BY_KIND["payoff-letter"].map((def) => def.key).sort(),
    );
    for (const field of Object.values(result.fields)) {
      expect(field).toMatchObject({ status: "unknown", value: null, candidates: [] });
      expect(field.reason).toContain("payoff request form");
    }
  });

  it("goes on to read when the document is the expected kind", async () => {
    const transport = withCheck(JSON.stringify({ kind: "payoff-letter", description: "letter" }));
    const result = await readDocument(form, transport, { checkKind: true });
    expect(result.documentTypeMismatch).toBeUndefined();
    expect(result.reads).toHaveLength(3);
    expect(result.usage).toEqual({ inputTokens: 7, outputTokens: 3 });
  });

  it("sends the type check at the tier it was given", async () => {
    const tiers: string[] = [];
    const spy: ModelTransport = {
      async complete(request) {
        tiers.push(request.tier);
        return {
          text: JSON.stringify({ kind: "other" }),
          usage: { inputTokens: 0, outputTokens: 0 },
        };
      },
    };
    const result = await readDocument(form, spy, { checkKind: true, tier: "hard" });
    expect(tiers).toEqual(["hard"]);
    expect(result.documentTypeMismatch?.note).toBe("This does not look like a payoff letter");
  });

  it("does not read a document whose type could not be checked", async () => {
    const result = await readDocument(form, withCheck("not json"), { checkKind: true });
    expect(result.documentTypeMismatch?.found).toBe("unchecked");
    expect(result.reads).toEqual([]);
    expect(result.fields.good_through_date?.status).toBe("unknown");
  });
});
