import type { AuditEvent } from "@clearfile/core";
import { createDemoRuntime, createFileFromContract } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import { describeEvent, eventFileId, fileActivity } from "./activity";
import {
  approveFollowUp,
  closeQueueItem,
  readSampleContract,
  resolveFieldValue,
  simulateInbound,
  startFileNow,
} from "./commands";
import { changeStateNow } from "./file-state";
import { enterDetailsNow } from "./new-file";

/** A file's whole first day: contract in, read, chosen, started, then mail and an approval. */
async function busyDay() {
  const rt = await playMorning(createDemoRuntime({ env: {} }));
  const pat = rt.actAs("processor");
  await readSampleContract(rt, pat);
  await resolveFieldValue(rt, pat, {
    documentId: "doc-contract-birch",
    field: "closing_date",
    value: "2027-01-08",
    note: "Matches the signature page",
  });
  startFileNow(rt, pat, "file-310-birch");
  await simulateInbound(rt, pat, "email-maple-wire-change");
  const draft = [...rt.ctx.store.drafts.list(rt.ctx.tenantId)].find((d) => d.status === "draft");
  await approveFollowUp(rt, rt.actAs("closer"), draft?.id ?? "");
  closeQueueItem(rt, rt.actAs("closer"), "queue:inbox:email-unrelated-vendor", "Not ours");
  return rt;
}

describe("fileActivity", () => {
  it("tells a file's story in plain sentences, with who did each step", async () => {
    const rt = await busyDay();
    const birch = fileActivity(rt.ctx, "file-310-birch", 100).map((e) => e.text);
    expect(birch).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Built the checklist:/),
        expect.stringMatching(/^Entered closing date: Jan 8 \(Matches the signature page\)\.$/),
        expect.stringMatching(
          /^Read the purchase contract three times\. 6 of 7 values were accepted\.$/,
        ),
        expect.stringMatching(/^Moved the file from .+ to .+\.$/),
        expect.stringMatching(/^Filled in the file from its contract: price \$415,000\.00\.$/),
      ]),
    );
    const resolved = fileActivity(rt.ctx, "file-310-birch", 100).find((e) =>
      e.text.startsWith("Entered closing date"),
    );
    expect(resolved?.actor).toBe("Pat Processor");
    const maple = fileActivity(rt.ctx, "file-123-maple", 200).map((e) => e.text);
    expect(maple.some((t) => /^Sorted an email:/.test(t))).toBe(true);
    expect(maple.some((t) => /^Approved a draft message\.$/.test(t))).toBe(true);
    expect(maple.some((t) => /^Marked a message as sent/.test(t))).toBe(true);
    expect(maple.some((t) => /^Drafted a follow-up/.test(t))).toBe(true);
    expect(maple.some((t) => /^Approved \(/.test(t))).toBe(true);
  });

  it("never lists the seeding event and leaves out other files' events", async () => {
    const rt = await busyDay();
    const all = fileActivity(rt.ctx, "file-123-maple", 500);
    expect(all.some((e) => /workspace seeded/i.test(e.text))).toBe(false);
    expect(fileActivity(rt.ctx, "file-9-cedar", 500).every((e) => !/Birch/.test(e.text))).toBe(
      true,
    );
  });
});

describe("dates in activity text", () => {
  it("never shows a raw 2027-01-16: every date in a sentence is the app's short date", async () => {
    const rt = await playMorning(createDemoRuntime({ env: {} }));
    const pat = rt.actAs("processor");
    const made = enterDetailsNow(rt, pat, {
      address: "27 Willow Court",
      state: "TX",
      buyer: "Priya Natarajan",
      seller: "Tomas Brandvold",
      price: "425000",
      closingDate: "2027-02-12",
    });
    const id = made.fileId ?? "";
    startFileNow(rt, pat, id);
    const texts = fileActivity(rt.ctx, id, 100).map((e) => e.text);
    expect(texts.join("\n")).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(texts).toContain(
      "Details entered by hand: address 27 Willow Court, state TX, buyer Priya Natarajan, seller Tomas Brandvold, price $425,000.00, closing Feb 12 (entered by Pat Processor).",
    );
    // The wording that carries a requirement's due date.
    expect(
      texts.some((t) => /^Asked a person to look: Still needed by [A-Z][a-z]{2} \d{1,2}: /.test(t)),
    ).toBe(true);
  });

  it("leaves other numbers and words alone", async () => {
    const { ctx } = await playMorning(createDemoRuntime({ env: {} }));
    const say = (after: string) =>
      describeEvent(ctx, {
        id: "e1",
        tenantId: ctx.tenantId,
        at: "2026-12-17T09:00:00.000Z",
        actorId: "user-pat",
        action: "queue.resolved",
        subject: { type: "file", id: "file-123-maple" },
        before: null,
        after,
      } as AuditEvent);
    expect(say("Closed 2027-01-16 and 2027-02-03, ref 20270116")).toBe(
      "Closed an item: Closed Jan 16 and Feb 3, ref 20270116",
    );
  });
});

describe("describeEvent and eventFileId", () => {
  const event = (over: Partial<AuditEvent>): AuditEvent =>
    ({
      id: "e1",
      tenantId: "tenant-maple-title",
      at: "2026-12-17T09:00:00.000Z",
      actorId: "user-pat",
      action: "file.opened",
      subject: { type: "file", id: "file-123-maple" },
      before: null,
      after: null,
      ...over,
    }) as AuditEvent;

  it("writes a sentence for each kind of event, and falls back to the action's words", async () => {
    const { ctx } = await playMorning(createDemoRuntime({ env: {} }));
    const say = (over: Partial<AuditEvent>) => describeEvent(ctx, event(over));
    expect(say({ action: "file.opened" })).toBe("Opened the file.");
    expect(say({ action: "money.call-back-recorded", after: "Called Harbor" })).toBe(
      "Recorded a call-back: Called Harbor.",
    );
    expect(say({ action: "money.instructions-verified", after: "ok" })).toBe(
      "Verified new payment instructions: ok.",
    );
    expect(say({ action: "settlement.cure-credit-added", after: "$10.00" })).toBe(
      "Added a credit: $10.00.",
    );
    expect(say({ action: "settlement.signed-off", after: "signed off by Cleo Closer" })).toBe(
      "Settlement signed off by Cleo Closer.",
    );
    expect(say({ action: "queue.raised", after: "x: Look at this" })).toBe(
      "Asked a person to look: Look at this",
    );
    expect(say({ action: "queue.resolved", after: "Done" })).toBe("Closed an item: Done");
    expect(say({ action: "document.uploaded", after: "Payoff added" })).toBe(
      "Added a document to the file (Payoff).",
    );
    expect(
      say({
        action: "document.field-resolved",
        subject: { type: "document", id: "x" },
        after: "weird",
      }),
    ).toBe("Entered a value.");
    expect(
      say({ action: "requirement.satisfied", subject: { type: "requirement", id: "nope" } }),
    ).toBe("A requirement is satisfied: a requirement.");
    expect(say({ action: "money.release-authorised", after: "all seven checks passed" })).toBe(
      "Authorised the release of the payoff. The bank portal sends the funds.",
    );
    expect(say({ action: "money.call-back-noted", after: "Spoke with a specialist." })).toBe(
      "Noted from the call: Spoke with a specialist.",
    );
    expect(say({ action: "money.call-back-noted", after: "Left a message" })).toBe(
      "Noted from the call: Left a message.",
    );
    expect(say({ action: "money.call-back-noted", after: "" })).toBe(
      "Added a note about the call.",
    );
    expect(say({ action: "payoff.lender-entered", after: "Harbor (entered by Cleo)" })).toBe(
      "Payoff lender: Harbor (entered by Cleo).",
    );
    expect(say({ action: "payoff.amount-entered", after: "$1.00 (entered by Cleo)" })).toBe(
      "Payoff amount: $1.00 (entered by Cleo).",
    );
    for (const action of ["payoff.instructions-entered", "payoff.instructions-accepted"]) {
      expect(say({ action, after: "account ending 4417" })).toBe(
        "Payment instructions. account ending 4417.",
      );
    }
    expect(
      say({ action: "contact.entered", after: "HOA manager: Hana <h@x.example> (entered by Pat)" }),
    ).toBe("Contact: HOA manager: Hana <h@x.example> (entered by Pat).");
    expect(say({ action: "something.new-thing" })).toBe("something new thing on 123 Maple St.");
    expect(say({ action: "something.else", subject: { type: "tenant", id: "t" } })).toBe(
      "something else on no file.",
    );
  });

  it("finds the file behind each kind of subject", async () => {
    const { ctx } = await playMorning(createDemoRuntime({ env: {} }));
    const at = (type: string, id: string) =>
      eventFileId(ctx, event({ subject: { type, id } as AuditEvent["subject"] }));
    expect(at("file", "file-48-oak")).toBe("file-48-oak");
    expect(at("document", "doc-payoff-maple")).toBe("file-123-maple");
    expect(at("document", "doc-nope")).toBeNull();
    expect(at("requirement", "file-123-maple:hoa-letter")).toBe("file-123-maple");
    expect(at("email", "email-maple-payoff")).toBe("file-123-maple");
    expect(at("email", "email-nope")).toBeNull();
    expect(at("approval", "nope")).toBeNull();
    expect(at("queue-item", "nope")).toBeNull();
    expect(at("draft", "nope")).toBeNull();
    expect(at("tenant", "t")).toBeNull();
  });
});

describe("a file started from a typed entry or a contract that could not be read", () => {
  it("says who typed it in, and that nothing could be read", async () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const typed = enterDetailsNow(rt, pat, {
      address: "27 Willow Court",
      state: "TX",
      buyer: "Priya Natarajan",
      seller: "",
      price: "425000",
      closingDate: "",
    });
    const typedText = fileActivity(rt.ctx, typed?.fileId ?? "").map((e) => e.text);
    expect(typedText).toContain(
      "Details entered by hand: address 27 Willow Court, state TX, buyer Priya Natarajan, price $425,000.00 (entered by Pat Processor).",
    );
    const failing = { complete: async () => Promise.reject(new Error("down")) };
    const made = await createFileFromContract(rt.ctx, pat, failing, {
      fileName: "x.pdf",
      pages: [["Residential Purchase Contract"]],
    });
    const fileId = made.ok ? made.value.fileId : "";
    expect(fileActivity(rt.ctx, fileId).map((e) => e.text)).toContain(
      "Nothing could be read from a document. Every value waits for a person.",
    );
    // A person fixing the state it was set to is on the file's history, with who and from what.
    changeStateNow(rt, pat, fileId, "WA");
    expect(fileActivity(rt.ctx, fileId).map((e) => e.text)).toContain(
      "Changed the state from TX (assumed, not in the address) to WA (entered by Pat Processor).",
    );
  });
});
