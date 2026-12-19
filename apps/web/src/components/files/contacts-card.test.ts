import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../app/(app)/files/[id]/contact-actions", () => ({ saveContactAction: vi.fn() }));
vi.mock("../action-form", () => ({
  SubmitButton: ({ children }: { children: ReactNode }) =>
    createElement("button", { type: "submit" }, children),
}));

import { ContactsCard } from "./contacts-card";

const choices = [
  { key: "hoa", label: "HOA manager" },
  { key: "agent", label: "Real estate agent" },
];
const rows = [
  {
    key: "hoa",
    label: "HOA manager",
    name: "Hana Example",
    email: "hana@hoa.example.com",
    entry: "Entered by Pat Example on Dec 17, 2026.",
  },
];
const html = (over: { rows?: typeof rows; mayEnter?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(ContactsCard, { fileId: "file-1", rows, choices, mayEnter: true, ...over }),
  );

describe("ContactsCard", () => {
  it("lists each contact with who entered it, and offers the form", () => {
    const page = html();
    expect(page).toContain("Hana Example");
    expect(page).toContain("hana@hoa.example.com");
    expect(page).toContain("Entered by Pat Example on Dec 17, 2026.");
    expect(page).toContain('aria-label="Add or change a contact"');
    expect(page).toContain("Real estate agent");
    expect(page).toContain("Save the contact");
  });

  it("says there is nobody yet, and shows no form to someone who may not change contacts", () => {
    const empty = html({ rows: [] });
    expect(empty).toContain("No contacts yet.");
    const locked = html({ mayEnter: false });
    expect(locked).toContain("You cannot change this file&#x27;s contacts.");
    expect(locked).not.toContain("<form");
  });
});
