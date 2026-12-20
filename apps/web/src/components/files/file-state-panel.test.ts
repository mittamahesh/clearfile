import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../app/actions", () => ({ changeStateAction: vi.fn() }));
vi.mock("../action-form", () => ({
  ActionForm: ({ children }: { children: ReactNode }) => createElement("form", null, children),
  SubmitButton: ({ children }: { children: ReactNode }) =>
    createElement("button", { type: "submit" }, children),
}));

import type { StateModel } from "../../lib/workspace/file-state";
import { FileStatePanel } from "./file-state-panel";

const model = (over: Partial<StateModel> = {}): StateModel => ({
  fileId: "file-new-1",
  state: "WA",
  heading: "WA, Washington",
  practice: "Escrow practice. At closing: escrow officer.",
  notice: null,
  canChange: true,
  ...over,
});
const html = (over: Partial<StateModel> = {}) =>
  renderToStaticMarkup(createElement(FileStatePanel, { model: model(over) }));

describe("FileStatePanel", () => {
  it("shows the file's state and its own practice model, and a way to change it", () => {
    const page = html();
    expect(page).toContain("WA, Washington");
    expect(page).toContain("Escrow practice. At closing: escrow officer.");
    expect(page).toContain("Change the state");
    expect(page).toContain('<option value="WA" selected="">WA, Washington</option>');
    expect(page).toContain('<option value="CA">CA, California</option>');
    expect(page).toContain("Save the state");
    expect(page).not.toContain("State not found");
  });

  it("says in plain words that the state was not found, and asks to confirm it", () => {
    const page = html({
      state: "TX",
      heading: "TX, Texas",
      notice: "State not found in the address: set to TX. Change it.",
    });
    expect(page).toContain("State not found in the address: set to TX. Change it.");
    expect(page).toContain("Confirm the state");
    expect(page).toContain('role="status"');
  });

  it("shows no form when the person cannot change the state", () => {
    const page = html({ canChange: false });
    expect(page).toContain("Escrow practice");
    expect(page).not.toContain("<form");
  });
});
