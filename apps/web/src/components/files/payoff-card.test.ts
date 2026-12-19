import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PayoffSectionModel } from "../../lib/workspace/payoff-model";

// What is under test is what the section shows and which forms it offers. The forms themselves
// only need to render here (they are driven in e2e/live-payoff-details.spec.ts).
vi.mock("../../app/(app)/files/[id]/payoff-actions", () => ({
  acceptReadInstructionsAction: vi.fn(),
  savePaymentInstructionsAction: vi.fn(),
  savePayoffAmountAction: vi.fn(),
  savePayoffLenderAction: vi.fn(),
}));
vi.mock("../action-form", () => ({
  SubmitButton: ({ children }: { children: ReactNode }) =>
    createElement("button", { type: "submit" }, children),
}));
vi.mock("../link-button", () => ({
  LinkButton: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));

import { PayoffCard } from "./payoff-card";

const empty: PayoffSectionModel = {
  fileId: "file-new-1",
  slug: "9-example-row",
  mayEnter: true,
  lender: null,
  amount: { display: "unknown", entry: null },
  instructions: null,
  read: null,
  defaults: { lenderName: "", lenderPhone: "", amount: "", beneficiary: "", bankName: "" },
};
const html = (model: PayoffSectionModel) =>
  renderToStaticMarkup(createElement(PayoffCard, { model }));

describe("PayoffCard", () => {
  it("offers a closer every form, says there is nothing yet, and shows the payoff as unknown", () => {
    const page = html(empty);
    expect(page).toContain("Payoff and payment details");
    expect(page).toContain("No payoff lender yet.");
    expect(page).toContain("No payment instructions yet.");
    expect(page).toContain(">unknown<");
    expect(page).not.toContain("$0");
    for (const label of [
      'aria-label="Payoff lender"',
      'aria-label="Payoff amount"',
      'aria-label="Payment instructions"',
      "Add the payoff lender",
      "Save the instructions",
      "Save the amount",
    ]) {
      expect(page).toContain(label);
    }
    expect(page).not.toContain("Money gate");
    expect(page).not.toContain("Only a closer or a manager");
  });

  it("asks where the phone number came from, and keeps the account number to its last four", () => {
    const page = html(empty);
    expect(page).toContain("Where you got this number");
    expect(page).toContain("Not the wire instructions, and not an email asking for a change");
    expect(page).toContain("Only the last four digits and a one-way fingerprint are kept");
    expect(page).toContain('autoComplete="off" spellCheck="false" name="account"');
  });

  it("shows the instructions masked with their status, who typed them, and a link to the money gate", () => {
    const page = html({
      ...empty,
      lender: {
        name: "Harbor Example Servicing",
        phone: "555-010-0188",
        entry: "Entered by Cleo Example on Dec 17, 2026. Source: The lender's website.",
      },
      instructions: {
        label: "Needs verifying",
        tone: "review",
        detail: "Not verified yet.",
        rows: [
          { label: "Routing", value: "•••••2461" },
          { label: "Account", value: "•••4417" },
        ],
        entry: "Typed in by Cleo Example on Dec 17, 2026.",
        partial: null,
      },
    });
    expect(page).toContain("Needs verifying");
    expect(page).toContain("•••••2461");
    expect(page).toContain("•••4417");
    expect(page).toContain("Typed in by Cleo Example on Dec 17, 2026.");
    expect(page).toContain(
      "Entered by Cleo Example on Dec 17, 2026. Source: The lender&#x27;s website.",
    );
    expect(page).toContain("Change the payoff lender");
    expect(page).toContain("Change the instructions");
    expect(page).toContain('href="/money?file=9-example-row"');
  });

  it("says plainly when only the last four digits are known", () => {
    const page = html({
      ...empty,
      instructions: {
        label: "Change held, needs verifying",
        tone: "held",
        detail: "These differ.",
        rows: [{ label: "Account", value: "•••4417" }],
        entry: null,
        partial: "Only the last four digits of the account are known from the document.",
      },
    });
    expect(page).toContain("Only the last four digits of the account are known from the document.");
  });

  it("shows a processor what is entered and no form at all", () => {
    const page = html({
      ...empty,
      mayEnter: false,
      amount: { display: "$184,206.07", entry: "Entered by Cleo Example on Dec 17, 2026." },
      lender: {
        name: "Harbor Example Servicing",
        phone: null,
        entry: "No phone number is on file yet.",
      },
    });
    expect(page).toContain("Only a closer or a manager can add or change these details.");
    expect(page).toContain("$184,206.07");
    expect(page).toContain("None yet");
    expect(page).not.toContain("<form");
    expect(page).not.toContain("<button");
  });

  it("puts the AI's reading beside its quotes and pages, with a button only when it can be accepted", () => {
    const rows = [
      {
        label: "Beneficiary",
        value: "Harbor Example Servicing",
        quote: "Pay to: Harbor Example Servicing",
        page: 2,
      },
      { label: "Bank", value: "Not read with confidence", quote: "", page: null },
    ];
    const open = html({ ...empty, read: { rows, problem: null, inUse: false } });
    expect(open).toContain("Read from the wire document");
    expect(open).toContain("page 2");
    expect(open).toContain("Pay to: Harbor Example Servicing");
    expect(open).toContain("Not read with confidence");
    expect(open).toContain("I have checked them. Use these instructions");
    expect(open).toContain("a phone check is still needed");

    const used = html({ ...empty, read: { rows, problem: null, inUse: true } });
    expect(used).toContain("You accepted these.");
    expect(used).not.toContain("I have checked them");

    const doubtful = html({
      ...empty,
      read: { rows, problem: "Type them in instead.", inUse: false },
    });
    expect(doubtful).toContain("Type them in instead.");
    expect(doubtful).not.toContain("I have checked them");

    const processor = html({
      ...empty,
      mayEnter: false,
      read: { rows, problem: null, inUse: false },
    });
    expect(processor).not.toContain("I have checked them");
  });
});
