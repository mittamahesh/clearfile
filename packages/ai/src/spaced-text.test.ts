import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { quoteOnPage } from "./quote";
import { letterSpaceLine, letterSpacePages } from "./spaced-support";
import { looksLetterSpaced, pagesMention, spacedQuoteSpan, squash } from "./spaced-text";

// Made-up text only. The two spaced examples are shaped like a real certificate's text layer.
const CERT = [
  "Subdivision Information Concerning 2517 Example Lane",
  "The Association’s managing agent is Example Property Management",
  "Regular assessment: $870.88 .",
  "Reserves for capital expenditures: $200000.00 .",
  "TREC NO. 37-5",
];
const SPACED = [
  "S u b d ivis io n In fo rm a t io n Co n c e rn in g 2517 Ex a m p le La n e",
  "T h e As so cia tio n ’s m a n a g in g a g e n t is Ex a m p le Pro p e rty M a n a g e m e n t",
  "Re g u la r a s s e s s m e n t : $ 870.88 .",
  "Re s e rve s fo r ca p ita l e x p e n d itu re s : $ 200000.00 .",
  "TREC NO. 3 7 - 5",
];
const doc = { pages: [{ page: 1, lines: SPACED }] };

describe("squash", () => {
  it("drops all spacing and invisible characters, folds case and plain-quotes", () => {
    expect(squash(" T h e  As​so cia tio n ’s ")).toBe("theassociation's");
    expect(squash("“Q u o te”")).toBe('"quote"');
  });
});

describe("looksLetterSpaced", () => {
  it("recognises a spaced text layer and not plain text", () => {
    expect(looksLetterSpaced(SPACED)).toBe(true);
    expect(looksLetterSpaced(CERT)).toBe(false);
  });
  it("is not fooled by a few lot letters or list marks", () => {
    expect(
      looksLetterSpaced(["Property: Lot A Block B Unit C in Round Rock, a made-up subdivision"]),
    ).toBe(false);
  });
  it("is false for a page with hardly any words", () => {
    expect(looksLetterSpaced(["a b c"])).toBe(false);
    expect(looksLetterSpaced([])).toBe(false);
  });
});

describe("quoteOnPage on a letter-spaced page", () => {
  it("finds a clean quote of the spaced text", () => {
    expect(
      quoteOnPage("The Association’s managing agent is Example Property Management", doc, 1),
    ).toBe(true);
    expect(quoteOnPage("Regular assessment: $870.88", doc, 1)).toBe(true);
    expect(quoteOnPage("TREC NO. 37-5", doc, 1)).toBe(true);
  });
  it("finds the page's own spaced text too", () => {
    expect(quoteOnPage("Re g u la r a s s e s s m e n t : $ 870.88 .", doc, 1)).toBe(true);
  });
  it("still rejects a quote that is not on the page", () => {
    expect(quoteOnPage("Regular assessment: $780.88", doc, 1)).toBe(false);
    expect(quoteOnPage("The Association’s managing agent is Another Company", doc, 1)).toBe(false);
    expect(quoteOnPage("Regular assessment: $870.88", doc, 2)).toBe(false);
  });
  it("never matches a plain page loosely", () => {
    const plain = { pages: [{ page: 1, lines: ["Regular assessment: $870 .88 for this lot"] }] };
    expect(quoteOnPage("Regular assessment: $870.88", plain, 1)).toBe(false);
  });
  it("does not place a quote too short to mean anything", () => {
    expect(spacedQuoteSpan("a", SPACED)).toBeNull();
  });
});

describe("spacedQuoteSpan", () => {
  it("maps a clean quote back to the page's own text", () => {
    expect(spacedQuoteSpan("managing agent is Example", SPACED)).toBe(
      "m a n a g in g a g e n t is Ex a m p le",
    );
  });
  it("joins a quote that runs over two lines with one space", () => {
    expect(spacedQuoteSpan("Lane The Association", SPACED)).toBe("La n e T h e As so cia tio n");
  });
  it("is null for a plain page and for a quote that is not there", () => {
    expect(spacedQuoteSpan("Regular assessment", CERT)).toBeNull();
    expect(spacedQuoteSpan("Regular dues", SPACED)).toBeNull();
  });
});

describe("pagesMention", () => {
  it("finds a phrase whatever the spacing", () => {
    expect(pagesMention([{ lines: SPACED }], "Subdivision Information")).toBe(true);
    expect(pagesMention([{ lines: SPACED }], "TREC NO. 37-5")).toBe(true);
    expect(pagesMention([{ lines: SPACED }], "resale certificate")).toBe(false);
  });
});

const LETTERS = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const word = fc
  .array(fc.constantFrom(...LETTERS), { minLength: 2, maxLength: 9 })
  .map((letters) => letters.join(""));
const sentence = fc.array(word, { minLength: 8, maxLength: 16 }).map((words) => words.join(" "));

describe("properties", () => {
  it("a quote that is on a letter-spaced page is found, whatever the spacing", () => {
    fc.assert(
      fc.property(sentence, fc.integer({ min: 0, max: 1000 }), (text, seed) => {
        const page = { pages: [{ page: 1, lines: [letterSpaceLine(text, seed)] }] };
        fc.pre(looksLetterSpaced(page.pages[0]?.lines ?? []));
        expect(quoteOnPage(text, page, 1)).toBe(true);
      }),
    );
  });

  it("a quote that is not on the page is rejected, spaced page or not", () => {
    fc.assert(
      fc.property(sentence, fc.integer({ min: 0, max: 1000 }), word, (text, seed, extra) => {
        const spaced = { pages: [{ page: 1, lines: [letterSpaceLine(text, seed)] }] };
        const plain = { pages: [{ page: 1, lines: [text] }] };
        // Letters the page does not have, anywhere in the quote, mean it is not on the page.
        const notThere = `${text} ${extra}Q9`;
        expect(quoteOnPage(notThere, spaced, 1)).toBe(false);
        expect(quoteOnPage(notThere, plain, 1)).toBe(false);
        expect(quoteOnPage(`${extra}Q9 ${text}`, spaced, 1)).toBe(false);
      }),
    );
  });

  it("a quote cut from the middle of a spaced page maps back to text that squashes to it", () => {
    fc.assert(
      fc.property(
        sentence,
        fc.integer({ min: 0, max: 1000 }),
        fc.nat(),
        fc.nat(),
        (text, seed, a, b) => {
          const lines = [letterSpaceLine(text, seed)];
          fc.pre(looksLetterSpaced(lines));
          const chars = text.replace(/ /g, "");
          const start = a % Math.max(1, chars.length - 6);
          const quote = chars.slice(start, start + 5 + (b % 6));
          const span = spacedQuoteSpan(quote, lines);
          expect(span).not.toBeNull();
          expect(squash(span ?? "")).toBe(squash(quote));
        },
      ),
    );
  });

  it("spacing a whole page keeps its text", () => {
    fc.assert(
      fc.property(fc.array(sentence, { minLength: 1, maxLength: 4 }), (lines) => {
        const [page] = letterSpacePages([lines]);
        expect(page?.map(squash).join("")).toBe(lines.map(squash).join(""));
      }),
    );
  });
});
