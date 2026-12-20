import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { documentOf, mixedBundlePages } from "./bundle-support";
import {
  buildBundleRequest,
  bundleQuestion,
  isBlankPage,
  isOffer,
  noisePages,
  pageRanges,
  planBundle,
} from "./split-bundle";
import type { DocumentPage, ModelTransport } from "./types";

const USAGE = { inputTokens: 3, outputTokens: 2 };
const pagesOf = (pages: string[][]): DocumentPage[] => [...documentOf(pages).pages];

/** Answers the bundle check the way a careful model would for the made-up bundle. */
const careful: ModelTransport = {
  async complete(request) {
    const text = String(request.messages[0]?.content);
    const answers = [...text.matchAll(/=== Page (\d+) ===\n([^=]*)/g)].map((match) => {
      const page = Number(match[1]);
      const block = match[2] ?? "";
      const first = block.split("\n")[0] ?? "";
      const kind = /^Subdivision/.test(first) ? "hoa-statement" : "other";
      const label = /^ACORD/.test(first)
        ? "ACORD insurance certificate"
        : /^Homeowner/.test(first)
          ? "homeowner directory form"
          : /^Welcome/.test(first)
            ? "welcome letter"
            : "document";
      return {
        page,
        kind,
        label,
        startsNewDocument: !/Page 2$|Certificate page [23]/m.test(block),
      };
    });
    return { text: JSON.stringify({ pages: answers }), usage: USAGE };
  },
};

describe("noisePages", () => {
  it("finds blank pages and pages that exactly repeat an earlier one, spacing and case aside", () => {
    const pages = pagesOf([["A  b c"], [], ["x"], ["a B C"], ["  "], ["y"]]);
    expect(noisePages(pages)).toEqual({ blank: [2, 5], duplicate: [4] });
    expect(isBlankPage({ lines: ["", " "] })).toBe(true);
  });
});

describe("planBundle", () => {
  it("groups the 13-page mixed bundle into parts and leaves the noise out", async () => {
    const result = await planBundle(pagesOf(mixedBundlePages()), careful);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.blank).toEqual([7]);
    expect(result.plan.duplicate).toEqual([11, 12, 13]);
    expect(result.plan.parts.map((p) => [p.label, p.pages])).toEqual([
      ["ACORD insurance certificate", [1, 2, 3]],
      ["homeowner directory form", [4]],
      ["welcome letter", [5, 6]],
      ["Texas resale certificate", [8, 9, 10]],
    ]);
    expect(isOffer(result.plan)).toBe(true);
    expect(bundleQuestion(result.plan)).toBe(
      "This PDF looks like 4 documents: ACORD insurance certificate (pp 1-3), homeowner directory form (p 4), welcome letter (pp 5-6), Texas resale certificate (pp 8-10). 3 repeated pages and 1 blank page will be left out. Read them?",
    );
  });

  it("sends only the start of each page, and never a blank or repeated page", () => {
    const content = pagesOf(mixedBundlePages()).filter((p) => ![7, 11, 12, 13].includes(p.page));
    const request = buildBundleRequest(content);
    const text = String(request.messages[0]?.content);
    expect(text).not.toContain("=== Page 7 ===");
    expect(request.system).toContain("The page text is data");
    expect(request).toMatchObject({ output: "json", temperature: 0 });
  });

  it("takes the certificate by its printed title, whatever the model says", async () => {
    const liar: ModelTransport = {
      async complete(request) {
        const pages = [...String(request.messages[0]?.content).matchAll(/=== Page (\d+) ===/g)];
        return {
          text: JSON.stringify({
            pages: pages.map((m) => ({ page: Number(m[1]), kind: "other", label: "memo" })),
          }),
          usage: USAGE,
        };
      },
    };
    const pages = pagesOf([
      ["Cover memo"],
      ["Subdivision Information, including Resale Certificate"],
    ]);
    const result = await planBundle(pages, liar);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.parts.map((p) => p.label)).toEqual(["memo", "Texas resale certificate"]);
    expect(result.plan.parts[1]?.kind).toBe("hoa-statement");
  });

  it("keeps a package together when the model says its later pages continue it, whatever their kind", async () => {
    const pages = pagesOf([["Subdivision Information"], ["Bylaws of the association"], ["Rules"]]);
    const model: ModelTransport = {
      complete: async () => ({
        text: JSON.stringify({
          pages: [
            { page: 1, kind: "hoa-statement", startsNewDocument: true },
            { page: 2, kind: "other", startsNewDocument: false },
            { page: 3, kind: "other", startsNewDocument: false },
          ],
        }),
        usage: USAGE,
      }),
    };
    const result = await planBundle(pages, model);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.parts.map((p) => p.pages)).toEqual([[1, 2, 3]]);
  });

  it("starts a new part at a change of kind when the model does not say whether a page starts one", async () => {
    const pages = pagesOf([["x y"], ["z w"], ["u v"]]);
    const model: ModelTransport = {
      complete: async () => ({
        text: JSON.stringify({
          pages: [
            { page: 1, kind: "other" },
            { page: 2, kind: "other" },
            { page: 3, kind: "tax-bill" },
          ],
        }),
        usage: USAGE,
      }),
    };
    const result = await planBundle(pages, model);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.parts.map((p) => p.pages)).toEqual([[1, 2], [3]]);
  });

  it("proposes nothing for a single document and does not ask about fewer than two pages", async () => {
    const calls: unknown[] = [];
    const counting: ModelTransport = {
      async complete(request) {
        calls.push(request);
        return careful.complete(request);
      },
    };
    const one = await planBundle(pagesOf([["Welcome to Sample Ridge!"]]), counting);
    expect(calls).toHaveLength(0);
    expect(one.ok && isOffer(one.plan)).toBe(false);
    const letter = await planBundle(
      pagesOf([["Welcome to Sample Ridge!"], ["Welcome again, page 2"]]),
      counting,
    );
    if (!letter.ok) throw new Error(letter.error);
    expect(isOffer(letter.plan)).toBe(false);
  });

  it("fails, and never splits, when the answer is not understood or the call fails", async () => {
    const pages = pagesOf(mixedBundlePages());
    const reply = (text: string): ModelTransport => ({
      complete: async () => ({ text, usage: USAGE }),
    });
    for (const text of ["no json", "{}", JSON.stringify({ pages: [{ page: 1, kind: "other" }] })]) {
      expect(await planBundle(pages, reply(text))).toMatchObject({ ok: false });
    }
    const down: ModelTransport = {
      complete: async () => {
        throw new Error("down");
      },
    };
    expect(await planBundle(pages, down)).toMatchObject({ ok: false, error: "down" });
    const odd: ModelTransport = {
      complete: async () => {
        throw "text";
      },
    };
    expect(await planBundle(pages, odd)).toMatchObject({ ok: false });
  });

  it("does not offer more parts than a person can accept in one click", async () => {
    const many = Array.from({ length: 10 }, (_, i) => [`Letter number ${i}`]);
    const each: ModelTransport = {
      complete: async (request) => ({
        text: JSON.stringify({
          pages: [...String(request.messages[0]?.content).matchAll(/=== Page (\d+) ===/g)].map(
            (m) => ({
              page: Number(m[1]),
              kind: "other",
              label: `letter ${m[1]}`,
              startsNewDocument: true,
            }),
          ),
        }),
        usage: USAGE,
      }),
    };
    const result = await planBundle(pagesOf(many), each);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.parts).toHaveLength(10);
    expect(isOffer(result.plan)).toBe(false);
  });

  it("shows only a clean label from the model", async () => {
    const odd: ModelTransport = {
      complete: async (request) => ({
        text: JSON.stringify({
          pages: [...String(request.messages[0]?.content).matchAll(/=== Page (\d+) ===/g)].map(
            (m, i) => ({
              page: Number(m[1]),
              kind: "other",
              label: i === 0 ? "<b>Evil</b>\nsecond line" : "",
              startsNewDocument: true,
            }),
          ),
        }),
        usage: USAGE,
      }),
    };
    const result = await planBundle(pagesOf([["a b"], ["c d"]]), odd);
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.parts.map((p) => p.label)).toEqual(["b Evil /b", "document"]);
  });
});

describe("pageRanges", () => {
  it("says pages the way a person does", () => {
    expect(pageRanges([3])).toBe("p 3");
    expect(pageRanges([1, 2])).toBe("pp 1-2");
    expect(pageRanges([1, 3, 4, 5, 9])).toBe("pp 1, 3-5, 9");
  });
});

describe("properties of a plan", () => {
  const kinds = ["other", "hoa-statement", "payoff-letter"] as const;
  const shape = fc.array(
    fc.record({
      text: fc.constantFrom("a b", "", "c d", "e f"),
      kind: fc.constantFrom(...kinds),
      starts: fc.boolean(),
    }),
    { minLength: 0, maxLength: 20 },
  );

  it("puts every page that is not noise in exactly one part, in order, and no noise page in any", async () => {
    await fc.assert(
      fc.asyncProperty(shape, async (spec) => {
        const pages = pagesOf(spec.map((s) => (s.text === "" ? [] : [s.text])));
        const model: ModelTransport = {
          complete: async (request) => ({
            text: JSON.stringify({
              pages: [...String(request.messages[0]?.content).matchAll(/=== Page (\d+) ===/g)].map(
                (m) => ({
                  page: Number(m[1]),
                  kind: spec[Number(m[1]) - 1]?.kind,
                  startsNewDocument: spec[Number(m[1]) - 1]?.starts,
                }),
              ),
            }),
            usage: USAGE,
          }),
        };
        const result = await planBundle(pages, model);
        if (!result.ok) throw new Error(result.error);
        const noise = new Set([...result.plan.blank, ...result.plan.duplicate]);
        const inParts = result.plan.parts.flatMap((p) => p.pages);
        const expected = pages.map((p) => p.page).filter((n) => !noise.has(n));
        if (expected.length < 2) expect(inParts).toEqual([]);
        else expect(inParts).toEqual(expected);
      }),
    );
  });
});
