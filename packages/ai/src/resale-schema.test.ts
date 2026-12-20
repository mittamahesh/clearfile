import { describe, expect, it } from "vitest";
import { parseResaleAnswer } from "./resale-schema";

const answer = {
  documents: [
    {
      kind: "bylaws",
      title: " Bylaws ",
      titleQuote: "Bylaws",
      titlePage: 2,
      firstPage: 2,
      lastPage: 3,
    },
    { kind: "rules", firstPage: 0, lastPage: 1 },
  ],
  certificate: {
    first_refusal: { value: "no", quote: "[ ] Yes [X] No", page: 2 },
    reserves: { value: "  ", quote: null },
    broken: "not an object",
  },
  fees: [
    { amount: { value: "10.00", quote: "$10.00", page: 1 }, description: null, payee: undefined },
    7,
  ],
  insured: { value: "Sample Ridge Homeowners Association", quote: "Insured", page: 1 },
  policies: [
    {
      type: "scuba-cover",
      policyNumber: { value: "X-1", quote: "X-1", page: 1 },
      limits: [{ label: "Each", amount: { value: "1.00", quote: "$1.00", page: 1 } }, "bad"],
    },
  ],
  parties: [{ role: "remit-to", name: { value: "A", quote: "A", page: 1 } }, { role: "somebody" }],
};

describe("parseResaleAnswer", () => {
  it("keeps what has the right shape and drops what does not", () => {
    const parsed = parseResaleAnswer(JSON.stringify(answer));
    expect(parsed?.documents).toEqual([
      {
        kind: "bylaws",
        title: "Bylaws",
        titleQuote: "Bylaws",
        titlePage: 2,
        firstPage: 2,
        lastPage: 3,
      },
    ]);
    expect(parsed?.certificate.first_refusal).toEqual({
      value: "no",
      quote: "[ ] Yes [X] No",
      page: 2,
    });
    expect(parsed?.certificate.reserves).toEqual({ value: null, quote: null, page: null });
    expect(parsed?.certificate.broken).toEqual({ value: null, quote: null, page: null });
    expect(parsed?.fees).toHaveLength(1);
    expect(parsed?.fees[0]?.description.value).toBeNull();
    expect(parsed?.policies[0]?.type).toBe("other");
    expect(parsed?.policies[0]?.limits).toHaveLength(1);
    expect(parsed?.parties).toHaveLength(1);
    expect(parsed?.parties[0]?.address.value).toBeNull();
    expect(parsed?.certificateDate.value).toBeNull();
  });

  it("accepts an empty object: everything is then unknown", () => {
    expect(parseResaleAnswer("{}")).toMatchObject({
      documents: [],
      fees: [],
      policies: [],
      parties: [],
    });
  });

  it("fails the whole read when the answer is not an object of this shape", () => {
    expect(parseResaleAnswer("I cannot help")).toBeNull();
    expect(parseResaleAnswer("[1, 2]")).toBeNull();
    expect(parseResaleAnswer(JSON.stringify({ documents: "none" }))).toBeNull();
  });

  it("reads an answer wrapped in a code fence", () => {
    expect(
      parseResaleAnswer(`\`\`\`json\n${JSON.stringify({ insured: { value: "A" } })}\n\`\`\``)
        ?.insured.value,
    ).toBe("A");
  });
});
