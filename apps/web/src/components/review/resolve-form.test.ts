import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FieldRow } from "../../lib/workspace/review-model";
import { ResolveForm } from "./resolve-form";

// The form's own behaviour is what is under test: the buttons around it only need to render.
vi.mock("../../app/actions", () => ({ resolveFieldAction: vi.fn() }));
vi.mock("../action-form", () => ({
  ActionForm: ({ children }: { children: ReactNode }) => createElement("form", null, children),
  SubmitButton: ({ children }: { children: ReactNode }) =>
    createElement("button", { type: "submit" }, children),
}));

const row = (over: Partial<FieldRow>): FieldRow => ({
  key: "permit_status",
  label: "Permits",
  type: "choice",
  hint: "Answer from the page.",
  status: "needs-human",
  chip: { tone: "review", label: "Needs a person" },
  display: "Unknown",
  value: null,
  reads: { agree: 0, of: 3 },
  detail: "",
  focus: null,
  focusIsGuess: false,
  candidates: [],
  options: [],
  suggestions: [],
  resolved: null,
  resolvable: true,
  ...over,
});

const html = (field: FieldRow) =>
  renderToStaticMarkup(createElement(ResolveForm, { documentId: "doc-1", field }));

describe("ResolveForm", () => {
  it("offers a choice field as radio buttons in plain words, one required answer", () => {
    const out = html(
      row({
        options: [
          { value: "no-open-permits", label: "No open permits" },
          { value: "open-or-expired-permits", label: "Open or expired permits" },
        ],
        candidates: [
          {
            read: 2,
            value: "no-open-permits",
            display: "No open permits",
            quote: "NO OPEN PERMITS",
            page: 1,
            verified: true,
            problem: null,
          },
        ],
      }),
    );
    expect(out.match(/type="radio"/g)).toHaveLength(2);
    expect(out).toContain('value="no-open-permits"');
    expect(out).toContain("No open permits");
    expect(out).toContain("Open or expired permits");
    expect(out).toContain("(read 2)");
    expect(out).toContain("required");
    // Free text would let a typo become an answer: there is none for a choice.
    expect(out).not.toContain('type="text"');
    expect(out).toContain("Your choice for permits");
    expect(out).toContain("Why this value? (required)");
  });

  it("keeps a typed value for every other kind of field", () => {
    const out = html(row({ key: "parcel_id", label: "Parcel ID", type: "text" }));
    expect(out).toContain('type="text"');
    expect(out).toContain("Type the value");
    expect(out).not.toContain('type="radio"');
  });

  it("falls back to typing when a choice field has no listed answers", () => {
    expect(html(row({ options: [] }))).toContain("Type the value");
  });
});
