import { describe, expect, it } from "vitest";
import {
  applyDocuments,
  buildChecklist,
  checklistSize,
  confirmRequirement,
  isResolved,
  practiceModelForState,
  practiceRules,
  waiveRequirement,
} from "./checklist";
import { UNKNOWN_CLOSING_DATE } from "./dates";
import type { Requirement } from "./schemas";
import { makeDocument, makeFile } from "./testing";

const codes = (file = makeFile()) => buildChecklist(file).map((r) => r.code);

describe("buildChecklist", () => {
  it("builds nothing while the closing date is unknown, so no due date is invented", () => {
    const file = makeFile({ closingDate: UNKNOWN_CLOSING_DATE });
    expect(buildChecklist(file)).toEqual([]);
    expect(checklistSize(file)).toBe(buildChecklist(makeFile()).length);
  });

  it("builds a purchase checklist with a payoff when a payoff lender is a party", () => {
    expect(codes()).toEqual([
      "purchase-contract",
      "hoa-letter",
      "commitment",
      "payoff-letter",
      "wire-instructions",
      "closing-disclosure",
      "closing-attendees",
    ]);
  });

  it("leaves out the payoff for a purchase with no payoff lender", () => {
    const file = makeFile({
      parties: [
        { role: "buyer", name: "Bea" },
        { role: "seller", name: "Sam" },
      ],
    });
    expect(codes(file)).not.toContain("payoff-letter");
  });

  it("always asks for payoff and lender instructions on a refinance", () => {
    const file = makeFile({
      type: "refinance",
      parties: [
        { role: "buyer", name: "Bea" },
        { role: "lender", name: "Lender" },
      ],
    });
    const list = codes(file);
    expect(list).toContain("lender-instructions");
    expect(list).toContain("payoff-letter");
    expect(list).not.toContain("purchase-contract");
    expect(list).not.toContain("hoa-letter");
  });

  it("adds an attorney review step only in attorney states", () => {
    expect(codes(makeFile({ statePracticeModel: "attorney" }))).toContain("attorney-review");
    expect(codes(makeFile({ statePracticeModel: "escrow" }))).not.toContain("attorney-review");
    expect(codes(makeFile({ statePracticeModel: "title-company" }))).not.toContain(
      "attorney-review",
    );
  });

  it("adds escrow instructions only in escrow states", () => {
    expect(codes(makeFile({ statePracticeModel: "escrow" }))).toContain("escrow-instructions");
    expect(codes(makeFile({ statePracticeModel: "attorney" }))).not.toContain(
      "escrow-instructions",
    );
  });

  it("changes who must attend closing by practice model", () => {
    const label = (model: "escrow" | "attorney" | "title-company") =>
      buildChecklist(makeFile({ statePracticeModel: model })).find(
        (r) => r.code === "closing-attendees",
      )?.label;
    expect(label("attorney")).toContain("attorney");
    expect(label("escrow")).toContain("escrow officer");
    expect(label("title-company")).toContain("closer");
    expect(practiceRules("attorney").attorneyReview).toBe(true);
    expect(practiceRules("escrow").closingAttendees).toEqual(["escrow officer"]);
  });

  it("sets due dates from the closing date and stable ids", () => {
    const list = buildChecklist(makeFile({ closingDate: "2026-03-20" }));
    const commitment = list.find((r) => r.code === "commitment");
    expect(commitment).toMatchObject({
      id: "file-maple:commitment",
      dueAt: "2026-02-27",
      status: "open",
    });
    expect(list.every((r) => r.tenantId === "tenant-a" && r.fileId === "file-maple")).toBe(true);
    expect(buildChecklist(makeFile())).toEqual(buildChecklist(makeFile()));
  });

  it("maps states to practice models", () => {
    expect(practiceModelForState("ny")).toBe("attorney");
    expect(practiceModelForState("CA")).toBe("escrow");
    expect(practiceModelForState("TX")).toBe("title-company");
  });

  it("gives Washington the escrow model and builds its checklist from that", () => {
    expect(practiceModelForState("WA")).toBe("escrow");
    const wa = buildChecklist(
      makeFile({ state: "WA", statePracticeModel: practiceModelForState("WA") }),
    );
    expect(wa.map((r) => r.code)).toContain("escrow-instructions");
    expect(wa.find((r) => r.code === "closing-attendees")?.label).toBe(
      "Closing attendees confirmed: escrow officer",
    );
    const tx = buildChecklist(
      makeFile({ state: "TX", statePracticeModel: practiceModelForState("TX") }),
    );
    expect(tx.map((r) => r.code)).not.toContain("escrow-instructions");
    expect(tx.find((r) => r.code === "closing-attendees")?.label).toBe(
      "Closing attendees confirmed: closer, buyer, seller",
    );
  });
});

describe("applyDocuments", () => {
  it("satisfies an open requirement from a matching document on the same file", () => {
    const reqs = buildChecklist(makeFile());
    const out = applyDocuments(reqs, [makeDocument()]);
    expect(out.find((r) => r.code === "payoff-letter")).toMatchObject({
      status: "satisfied",
      satisfiedByDocumentId: "doc-1",
    });
    expect(out.find((r) => r.code === "commitment")?.status).toBe("open");
  });

  it("ignores documents from another file or tenant", () => {
    const reqs = buildChecklist(makeFile());
    const out = applyDocuments(reqs, [
      makeDocument({ fileId: "other" }),
      makeDocument({ tenantId: "tenant-b" }),
    ]);
    expect(out.every((r) => r.status === "open")).toBe(true);
  });

  it("leaves waived and manual requirements alone", () => {
    const reqs = buildChecklist(makeFile());
    const waived = waiveRequirement(reqs[0] as Requirement, "Seller paid at signing", "user-cleo");
    if (!waived.ok) throw new Error("expected ok");
    const out = applyDocuments(
      [waived.value, ...reqs.slice(1)],
      [makeDocument({ kind: "purchase-contract" })],
    );
    expect(out[0]?.status).toBe("waived");
    expect(out.find((r) => r.code === "closing-attendees")?.status).toBe("open");
  });
});

describe("waive and confirm", () => {
  const req = buildChecklist(makeFile())[0] as Requirement;

  it("needs a written reason", () => {
    expect(waiveRequirement(req, "   ", "u")).toEqual({
      ok: false,
      reason: "A waiver needs a written reason",
    });
  });

  it("records the reason and who waived", () => {
    const result = waiveRequirement(req, " Not applicable ", "user-cleo");
    expect(result).toMatchObject({
      ok: true,
      value: { status: "waived", waivedReason: "Not applicable", waivedBy: "user-cleo" },
    });
  });

  it("counts satisfied, and waived with a reason, as resolved", () => {
    expect(isResolved(req)).toBe(false);
    expect(isResolved(confirmRequirement(req))).toBe(true);
    expect(isResolved({ ...req, status: "waived", waivedReason: "ok" })).toBe(true);
    expect(isResolved({ ...req, status: "waived" })).toBe(false);
    expect(isResolved({ ...req, status: "waived", waivedReason: "  " })).toBe(false);
  });
});
