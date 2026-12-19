import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Greeting } from "./greeting";

const html = (serverGreeting: string | null) =>
  renderToString(createElement(Greeting, { firstName: "Cleo", serverGreeting }));

describe("Greeting", () => {
  it("says what the server knew when it already had the viewer's zone", () => {
    expect(html("Good afternoon")).toContain("Good afternoon, Cleo");
  });

  it("says a plain Hello on a first visit, never a guess at the time of day", () => {
    const first = html(null);
    expect(first).toContain("Hello, Cleo");
    expect(first).not.toMatch(/Good (morning|afternoon|evening)/);
  });
});
