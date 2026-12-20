import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BundleOffer } from "./bundle-offer";

const offer = {
  pageCount: 5,
  parts: [
    { label: "welcome letter", pages: [1, 2] },
    { label: "HOA certificate", pages: [3, 4, 5] },
  ],
};

describe("BundleOffer", () => {
  it("offers one click to read the documents and one to keep the PDF whole", () => {
    const html = renderToStaticMarkup(
      createElement(BundleOffer, { offer, disabled: false, onRead: () => {}, onWhole: () => {} }),
    );
    expect(html).toContain("Read the 2 documents");
    expect(html).toContain("Read as one document");
    expect(html).not.toContain('disabled=""');
  });

  it("is switched off while something is being read", () => {
    const html = renderToStaticMarkup(
      createElement(BundleOffer, { offer, disabled: true, onRead: () => {}, onWhole: () => {} }),
    );
    expect(html.match(/disabled=""/g)?.length).toBe(2);
  });
});
