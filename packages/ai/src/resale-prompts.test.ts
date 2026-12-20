import { describe, expect, it } from "vitest";
import { RESALE_FIELDS, resaleField } from "./resale-fields";
import {
  buildResaleRequest,
  RESALE_SYSTEM_START,
  RESALE_VARIANTS,
  renderPages,
} from "./resale-prompts";

const input = {
  id: "pkg-1",
  pages: [
    { page: 1, lines: ["Line one", "Line two"] },
    { page: 2, lines: ["Line three"] },
  ],
};

describe("buildResaleRequest", () => {
  it("is the same text every time, so a recording can match it", () => {
    const [first] = RESALE_VARIANTS;
    expect(buildResaleRequest(input, first)).toEqual(buildResaleRequest(input, first));
  });

  it("asks two different models, one stronger and colder or warmer", () => {
    const tiers = RESALE_VARIANTS.map((variant) => variant.tier);
    expect(tiers).toEqual(["standard", "hard"]);
    const requests = RESALE_VARIANTS.map((variant) => buildResaleRequest(input, variant));
    expect(requests[0]?.messages[0]?.content).not.toEqual(requests[1]?.messages[0]?.content);
  });

  it("puts the page numbers, the field list and the rule about unknown in the request", () => {
    const request = buildResaleRequest(input, RESALE_VARIANTS[0]);
    const text = String(request.messages[0]?.content);
    expect(request.system.startsWith(RESALE_SYSTEM_START)).toBe(true);
    expect(request.system).toContain("Unknown is never zero");
    expect(request.output).toBe("json");
    expect(text).toContain("Package id: pkg-1");
    expect(text).toContain("=== Page 2 ===\nLine three");
    for (const field of RESALE_FIELDS) expect(text).toContain(field.key);
  });

  it("renders pages with their numbers", () => {
    expect(renderPages(input.pages)).toBe(
      "=== Page 1 ===\nLine one\nLine two\n\n=== Page 2 ===\nLine three",
    );
  });
});

describe("resaleField", () => {
  it("finds a field by key and says nothing for an unknown key", () => {
    expect(resaleField("first_refusal")?.type).toBe("yes-no");
    expect(resaleField("nope")).toBeUndefined();
  });
});
