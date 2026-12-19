import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BrandBackdrop, BrandIllustration } from "./brand-art";
import { DotGrid } from "./dot-grid";
import { FormBottomArcs, FormTopArcs, PaperPlane } from "./form-art";

const PIECES = [
  ["BrandBackdrop", BrandBackdrop],
  ["BrandIllustration", BrandIllustration],
  ["FormTopArcs", FormTopArcs],
  ["FormBottomArcs", FormBottomArcs],
  ["PaperPlane", PaperPlane],
] as const;

const render = (piece: () => ReturnType<typeof BrandBackdrop>) =>
  renderToStaticMarkup(createElement(piece));

describe.each(PIECES)("%s", (_name, piece) => {
  const html = render(piece);

  it("is decoration: hidden from screen readers, unfocusable, deaf to the pointer", () => {
    expect(html.startsWith("<svg")).toBe(true);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("login-art");
  });

  it("carries no words, links, controls or tab stops", () => {
    for (const forbidden of ["<text", "<title", "<desc", "<a ", "<button", "<input", "tabindex"]) {
      expect(html).not.toContain(forbidden);
    }
    expect(html).not.toContain("<image");
    expect(html).not.toContain("<foreignObject");
    expect(html).not.toContain("href=");
  });

  it("takes every colour from a theme token, so it follows light and dark", () => {
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}["\s;]/);
    expect(html).not.toMatch(/(?:rgb|hsl)a?\(/);
    expect(html).toMatch(/var\(--color-[a-z-]+\)/);
  });

  it("does not animate, so there is nothing for reduced motion to switch off", () => {
    expect(html).not.toMatch(/<animate|<set |animation/);
  });
});

describe("the artwork is light", () => {
  it("is well under 15 KB of markup in all", () => {
    const total = PIECES.reduce((sum, [, piece]) => sum + render(piece).length, 0);
    expect(total).toBeLessThan(15_000);
  });

  it("uses no id twice, so two gradients never fight", () => {
    const ids = PIECES.flatMap(([, piece]) =>
      [...render(piece).matchAll(/ id="([^"]+)"/g)].map((match) => match[1]),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("where each piece shows", () => {
  it("hides the backdrop and the arcs on a phone, and the illustration and plane below xl", () => {
    expect(render(BrandBackdrop)).toMatch(/hidden[^"]*md:block/);
    expect(render(FormTopArcs)).toMatch(/hidden[^"]*md:block/);
    expect(render(FormBottomArcs)).toMatch(/hidden[^"]*md:block/);
    expect(render(BrandIllustration)).toMatch(/hidden[^"]*xl:block/);
    expect(render(PaperPlane)).toMatch(/hidden[^"]*xl:block/);
  });
});

describe("DotGrid", () => {
  const grid = (over: Partial<Parameters<typeof DotGrid>[0]> = {}) =>
    renderToStaticMarkup(
      createElement("svg", null, [
        createElement(DotGrid, {
          key: "g",
          x: 10,
          y: 20,
          cols: 3,
          rows: 2,
          gap: 5,
          fill: "var(--color-accent)",
          opacity: 0.2,
          ...over,
        }),
      ]),
    );

  it("draws columns times rows dots on a regular grid", () => {
    const html = grid();
    expect(html.match(/<circle/g)).toHaveLength(6);
    expect(html).toContain('cx="10" cy="20"');
    expect(html).toContain('cx="20" cy="25"');
    expect(html).toContain('fill="var(--color-accent)"');
    expect(html).toContain('fill-opacity="0.2"');
  });

  it("uses a small dot unless told another size", () => {
    expect(grid()).toContain('r="2.2"');
    expect(grid({ radius: 4 })).toContain('r="4"');
  });
});
