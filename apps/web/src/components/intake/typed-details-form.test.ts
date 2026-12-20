import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../app/actions", () => ({ enterDetailsAction: vi.fn() }));
vi.mock("../action-form", () => ({
  SubmitButton: ({ children }: { children: string }) =>
    createElement("button", { type: "submit" }, children),
}));

import { NO_DEFAULTS, TypedDetailsForm } from "./typed-details-form";

const html = (props: Parameters<typeof TypedDetailsForm>[0] = {}) =>
  renderToStaticMarkup(createElement(TypedDetailsForm, props));

describe("TypedDetailsForm", () => {
  it("asks for the state, and starts on the office's home state when nothing is known", () => {
    const page = html();
    expect(page).toContain("State (required)");
    expect(page).toContain('name="state"');
    expect(page).toContain('<option value="TX" selected="">TX, Texas</option>');
    expect(page).toContain('<option value="DC">DC, District of Columbia</option>');
    expect((page.match(/<option /g) ?? []).length).toBe(51);
  });

  it("shows the state a file already has", () => {
    const page = html({
      fileId: "file-new-1",
      defaults: { ...NO_DEFAULTS, address: "100 Example Way, Olympia, WA 98501", state: "WA" },
    });
    expect(page).toContain('<option value="WA" selected="">WA, Washington</option>');
    expect(page).toContain('value="100 Example Way, Olympia, WA 98501"');
  });
});
