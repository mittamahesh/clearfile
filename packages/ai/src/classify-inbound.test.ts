import { describe, expect, expectTypeOf, it } from "vitest";
import { buildInboundRequest, classifyInbound } from "./classify-inbound";
import { detectFlags } from "./inbound-flags";
import { matchFiles } from "./inbound-match";
import type { FileSummary, InboundClassification, InboundEmail } from "./inbound-types";
import type { ModelTransport } from "./types";

const files: FileSummary[] = [
  {
    id: "f1",
    propertyAddress: "123 Maple Street",
    parties: ["J. Rivera", "P. Okafor"],
    lender: "Harbor Mortgage",
    loanNumber: "HM-1",
  },
  {
    id: "f2",
    propertyAddress: "310 Birch Ln",
    parties: ["Alex Chen"],
    lender: null,
    loanNumber: null,
    orderNumber: "ORD-9",
  },
];

const email = (over: Partial<InboundEmail> = {}): InboundEmail => ({
  id: "e1",
  from: { name: "Sender", address: "s@example.com" },
  subject: "Hello",
  body: "Nothing here.",
  ...over,
});

function answering(json: unknown): ModelTransport {
  return {
    complete: async () => ({
      text: JSON.stringify(json),
      usage: { inputTokens: 0, outputTokens: 0 },
    }),
  };
}

const calm = {
  category: "payoff",
  fileId: null,
  phishing: false,
  wireChange: false,
  summary: "s",
  reasons: [],
};

describe("classifyInbound output type", () => {
  it("has no way to send, reply, forward or approve", () => {
    expectTypeOf<InboundClassification>().not.toHaveProperty("send");
    expectTypeOf<InboundClassification>().not.toHaveProperty("reply");
    expectTypeOf<InboundClassification>().not.toHaveProperty("action");
    expectTypeOf<InboundClassification["route"]>().toEqualTypeOf<"attach" | "person">();
  });
});

describe("matchFiles", () => {
  it("matches a street suffix written out and ranks by evidence", () => {
    const ranked = matchFiles(
      email({ subject: "Re: 123 Maple St", body: "Loan HM-1 for the Rivera sale" }),
      files,
    );
    expect(ranked[0]?.fileId).toBe("f1");
    expect(ranked[0]?.reasons.length).toBeGreaterThanOrEqual(3);
    expect(ranked).toHaveLength(1);
  });

  it("uses order numbers and full party names", () => {
    const ranked = matchFiles(email({ body: "Order ord-9 for Alex Chen" }), files);
    expect(ranked[0]).toMatchObject({ fileId: "f2" });
    expect(ranked[0]?.score).toBeGreaterThan(0.8);
  });
});

describe("detectFlags", () => {
  it("catches changed wire instructions in several phrasings", () => {
    for (const text of [
      "Our wire instructions have changed.",
      "Please use the new bank account below.",
      "Use account ending 4417 instead of the account ending 9082.",
      "The account has changed since last week.",
      "Here are the updated banking details.",
    ]) {
      expect(detectFlags(email({ body: text })).wireChange, text).toBe(true);
    }
    expect(detectFlags(email({ body: "Attached is the statement." })).wireChange).toBe(false);
  });

  it("needs two phishing signals", () => {
    expect(detectFlags(email({ body: "Please sign in at your convenience." })).phishing).toBe(
      false,
    );
    const flags = detectFlags(email({ body: "URGENT: click here to verify your account." }));
    expect(flags.phishing).toBe(true);
    expect(flags.reasons.join(" ")).toContain("urgency");
  });
});

describe("classifyInbound", () => {
  it("attaches on strong evidence the model agrees with, with a small confidence bump", async () => {
    const result = await classifyInbound(
      email({ subject: "123 Maple St payoff", body: "Loan HM-1" }),
      files,
      answering({ ...calm, fileId: "f1" }),
    );
    expect(result).toMatchObject({ fileId: "f1", route: "attach", hold: false, modelOk: true });
    expect(result.confidence).toBeGreaterThan(0.9);
  });

  it("attaches when the model offers no file but the rules are strong", async () => {
    const result = await classifyInbound(
      email({ subject: "310 Birch Ln" }),
      files,
      answering(calm),
    );
    expect(result).toMatchObject({ fileId: "f2", route: "attach" });
  });

  it("sends weak evidence to a person and keeps candidates to choose from", async () => {
    const result = await classifyInbound(
      email({ body: "About the Rivera sale" }),
      files,
      answering({ ...calm, fileId: "f1" }),
    );
    expect(result.route).toBe("person");
    expect(result.fileId).toBeNull();
    expect(result.candidates[0]?.fileId).toBe("f1");
    expect(result.reasons.join(" ")).toContain("does not clearly belong");
  });

  it("sends a contradicted match, an unknown file id, and a failed model to a person", async () => {
    const strong = email({ subject: "123 Maple St" });
    expect((await classifyInbound(strong, files, answering({ ...calm, fileId: "f2" }))).route).toBe(
      "person",
    );
    expect(
      (await classifyInbound(strong, files, answering({ ...calm, fileId: "nope" }))).route,
    ).toBe("person");
    const down: ModelTransport = {
      complete: async () => {
        throw new Error("down");
      },
    };
    const failed = await classifyInbound(strong, files, down);
    expect(failed).toMatchObject({ route: "person", modelOk: false, summary: "" });
    const odd = await classifyInbound(strong, files, answering({ nope: 1 }));
    expect(odd.modelOk).toBe(false);
    const prose: ModelTransport = {
      complete: async () => ({ text: "no", usage: { inputTokens: 0, outputTokens: 0 } }),
    };
    expect((await classifyInbound(strong, files, prose)).modelOk).toBe(false);
  });

  it("holds changed instructions but still attaches them to the file", async () => {
    const result = await classifyInbound(
      email({ subject: "123 Maple St", body: "Our wire instructions have changed." }),
      files,
      answering(calm),
    );
    expect(result).toMatchObject({
      fileId: "f1",
      route: "attach",
      wireChange: true,
      hold: true,
      category: "wire-instructions",
    });
  });

  it("lets the model raise a flag the rules missed, and never lowers one", async () => {
    const result = await classifyInbound(
      email({ subject: "123 Maple St" }),
      files,
      answering({ ...calm, phishing: true }),
    );
    expect(result).toMatchObject({ phishing: true, hold: true, route: "person" });
    const model = await classifyInbound(
      email({ subject: "123 Maple St" }),
      files,
      answering({ ...calm, wireChange: true }),
    );
    expect(model.wireChange).toBe(true);
  });

  it("falls back to unknown for a category the model invents", async () => {
    const result = await classifyInbound(
      email(),
      files,
      answering({ ...calm, category: "lottery" }),
    );
    expect(result.category).toBe("unknown");
  });

  it("builds a request that tells the model it cannot send", () => {
    const request = buildInboundRequest(email(), files, "hard");
    expect(request.system).toContain("cannot send");
    expect(request.tier).toBe("hard");
  });
});
