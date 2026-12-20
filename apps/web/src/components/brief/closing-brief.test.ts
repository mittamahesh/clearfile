import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../app/actions", () => ({ approveFollowUpAction: vi.fn() }));
vi.mock("../action-form", () => ({
  ActionForm: ({ children, fields }: { children: ReactNode; fields?: Record<string, string> }) =>
    createElement("form", { "data-fields": JSON.stringify(fields) }, children),
  SubmitButton: ({ children }: { children: ReactNode }) =>
    createElement("button", { type: "submit" }, children),
}));

import { computeBrief } from "../../lib/brief/compute";
import { clearInput } from "../../lib/brief/input-fixture";
import type { BriefInput, Gate } from "../../lib/brief/types";
import { ClosingBrief } from "./closing-brief";
import { StateChip } from "./state-chip";

const html = (input: BriefInput, canSend = true) =>
  renderToStaticMarkup(createElement(ClosingBrief, { brief: computeBrief(input), canSend }));

const draft = {
  id: "draft-1",
  to: "Dana Reyes <dana@example.test>",
  recipient: "Dana Reyes (HOA manager)",
  subject: "HOA payoff and status letter",
  body: "Hello Dana,\nPlease send the letter.",
  requirementCode: "hoa-letter",
  writtenBy: "Pat Processor",
  approver: "Cleo Closer",
};

describe("ClosingBrief", () => {
  it("says Ready to close in green, with every row clear and nothing to do next", () => {
    const page = html(clearInput());
    expect(page).toContain("Ready to close");
    expect(page).toContain("bg-clear-bg text-clear-fg");
    expect(page).toContain('data-brief="ready"');
    expect(page).not.toContain("Do next");
    expect(page.match(/data-state="clear"/g)).toHaveLength(8);
  });

  it("names each row's state in words, with the quote, page and a button to the exact place", () => {
    const page = html(
      clearInput({
        readings: {},
        instructions: {
          ...(clearInput().instructions as NonNullable<BriefInput["instructions"]>),
          changePending: true,
        },
        payoff: {
          ...clearInput().payoff,
          varianceCents: 551_746,
          quotedCents: 20_391_746,
        },
        varianceFlag: { open: true, documentId: "doc-payoff" },
      }),
    );
    expect(page).toContain("Held: needs you");
    expect(page).toContain("Not seen yet");
    expect(page).toContain("Not ready:");
    expect(page).toContain('href="/money?file=1-test-st"');
    expect(page).toContain("Phone the lender at 555-010-0188");
    expect(page).toContain("Do next");
    expect(page).toContain("Closer or processor");
  });

  it("shows a drafted message inline with an approve button, and says who may approve", () => {
    const page = html(
      clearInput({
        resale: null,
        requirements: [
          {
            code: "hoa-letter",
            label: "HOA",
            open: true,
            received: false,
            dueAt: "2026-12-12",
            ownerRole: "processor",
            askedOn: null,
          },
        ],
        drafts: [draft],
      }),
    );
    expect(page).toContain("Approve the drafted follow-up to Dana Reyes (HOA manager)");
    expect(page).toContain("Please send the letter.");
    expect(page).toContain("Approve and send");
    expect(page).toContain("Needs someone other than Pat Processor. Cleo Closer can approve it.");
    expect(page).toContain("&quot;draftId&quot;:&quot;draft-1&quot;");
  });

  it("only says Approve when mail cannot be sent, and when nobody else can approve", () => {
    const input = clearInput({
      resale: null,
      requirements: [
        {
          code: "hoa-letter",
          label: "HOA",
          open: true,
          received: false,
          dueAt: "2026-12-12",
          ownerRole: "processor",
          askedOn: null,
        },
      ],
      drafts: [{ ...draft, approver: null }],
    });
    const page = html(input, false);
    expect(page).not.toContain("Approve and send");
    expect(page).toContain(">Approve<");
    expect(page).toContain("Needs a second person to approve it.");
  });

  it("shows notes with their own quotes, and Waiting on others in grey", () => {
    const page = html(
      clearInput({
        schedule: {
          documentId: "doc-commitment",
          requirements: [{ text: "1. Pay the loan.", page: 2 }],
          exceptions: [],
        },
      }),
    );
    expect(page).toContain("Requirement: Pay the loan.");
    expect(page).toContain("Page 2: “1. Pay the loan.”");
    const waiting = html(
      clearInput({
        readings: {},
        schedule: null,
        requirements: [
          {
            code: "commitment",
            label: "C",
            open: true,
            received: false,
            dueAt: "2026-12-24",
            ownerRole: "closer",
            askedOn: "2026-12-14",
          },
        ],
      }),
    );
    expect(waiting).toContain("Waiting on others");
  });

  it("says Closed for a closed file with no steps", () => {
    const page = html(clearInput({ stage: "post-closing" }));
    expect(page).toContain("Closed");
    expect(page).not.toContain("Do next");
  });
});

describe("StateChip", () => {
  const chip = (g: Pick<Gate, "state" | "held">) =>
    renderToStaticMarkup(createElement(StateChip, { gate: g }));
  it("has a word for every state", () => {
    expect(chip({ state: "clear", held: false })).toContain("Clear");
    expect(chip({ state: "needs-you", held: false })).toContain("Needs you");
    expect(chip({ state: "waiting", held: false })).toContain("Waiting on others");
    expect(chip({ state: "not-seen", held: false })).toContain("Not seen yet");
    expect(chip({ state: "needs-you", held: true })).toContain("Held: needs you");
  });
});
