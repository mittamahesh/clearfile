import { createDemoRuntime } from "@clearfile/workflows";
import { beforeAll, describe, expect, it } from "vitest";
import { playMorning } from "../runtime";
import { fileActivity, overnightEvents } from "./activity";
import { documentName, documentRow, documentsOf, flagsOn, isReadable } from "./documents";
import { followUpsFor, openItemsFor, reviewDocumentId } from "./file-extras";
import { buildFileDetail, listFileCards, requirementRows } from "./file-model";

let rt: Awaited<ReturnType<typeof playMorning>>;
beforeAll(async () => {
  rt = await playMorning(createDemoRuntime({ env: {} }));
});

describe("listFileCards", () => {
  it("shows the five seeded files with real status, owner and lender", () => {
    const cards = listFileCards(rt.ctx);
    expect(cards.map((c) => [c.address, c.status.label, c.owner.name])).toEqual([
      ["123 Maple St", "Needs review", "Pat Processor"],
      ["48 Oak Ave", "Waiting on others", "Cleo Closer"],
      ["77 Elm St", "Waiting on others", "Pat Processor"],
      ["310 Birch Ln", "On track", "Pat Processor"],
      ["9 Cedar Ct", "On track", "Pat Processor"],
    ]);
    expect(cards[0]).toMatchObject({
      buyer: "J. Rivera",
      seller: "P. Okafor",
      lender: "Harbor Mortgage",
    });
    expect(cards[3]?.lender).toBe("No lender listed");
    expect(cards[3]?.stageIndex).toBe(0);
  });

  it("holds a file while a changed payment instruction waits for a call", async () => {
    const other = await playMorning(createDemoRuntime({ env: {} }));
    const { simulateInbound } = await import("./commands");
    await simulateInbound(other, other.actAs("processor"), "email-maple-wire-change");
    const maple = listFileCards(other.ctx).find((c) => c.id === "file-123-maple");
    expect(maple?.status).toEqual({ tone: "held", label: "Held" });
  });
});

describe("buildFileDetail", () => {
  it("is null for a file that does not exist", () => {
    expect(buildFileDetail(rt.ctx, "file-nope")).toBeNull();
  });

  it("lists requirements with plain notes, including the chase and the payoff gap", () => {
    const rows = requirementRows(rt.ctx, "file-123-maple");
    expect(rows.find((r) => r.id.endsWith("hoa-letter"))).toMatchObject({
      state: "waiting",
      note: expect.stringMatching(/Asked Dec 12\. Day 5 with no reply\. A follow-up is drafted/),
    });
    expect(rows.find((r) => r.id.endsWith("payoff-letter"))).toMatchObject({
      state: "review",
      note: expect.stringMatching(/\$1,900\.18 above the \$210,500\.00 estimate/),
    });
    expect(rows.find((r) => r.id.endsWith("closing-attendees"))?.note).toBe("Needed by Dec 20");
    expect(rows.filter((r) => r.state === "done")).toHaveLength(4);
  });

  it("lists documents newest first with whether each was read", () => {
    const docs = buildFileDetail(rt.ctx, "file-123-maple")?.documents ?? [];
    const dates = docs.map((d) => d.receivedOn);
    expect(dates).toEqual([...dates].sort().reverse());
    const payoff = docs.find((d) => d.id === "doc-payoff-maple");
    expect(payoff).toMatchObject({
      name: "Payoff letter",
      from: "payoffs@harbor-mortgage.example.com",
      pages: 2,
      read: true,
      status: { tone: "review", label: "2 things to check" },
    });
    const wire = docs.find((d) => d.id === "doc-wire-maple-original");
    expect(wire).toMatchObject({ from: "Added by staff", read: false, readable: true });
    expect(wire?.status.label).toBe("Not read yet");
    const seeded = docs.find((d) => d.id.startsWith("doc-seed-"));
    expect(seeded).toMatchObject({ from: "From the order", readable: false });
  });
});

describe("documents", () => {
  it("names documents by kind, or by their first line for email", () => {
    const docs = documentsOf(rt.ctx, "file-123-maple");
    const email = docs.find((d) => d.id === "doc-email-email-maple-payoff");
    expect(email && documentName(email)).toMatch(/^Email: Payoff statement/);
    expect(email && isReadable(email)).toBe(false);
    const payoff = docs.find((d) => d.id === "doc-payoff-maple");
    expect(payoff && documentName(payoff)).toBe("Payoff letter");
    expect(payoff && documentRow(rt.ctx, payoff).read).toBe(true);
  });

  it("lists review flags with open ones first", () => {
    const flags = flagsOn(rt.ctx, "doc-payoff-maple");
    expect(flags.map((f) => f.open)).toEqual([true, true]);
    expect(flagsOn(rt.ctx, "doc-wire-maple-original")).toEqual([]);
  });
});

describe("file extras", () => {
  it("lists follow-ups with who wrote them and who may approve", () => {
    const [draft] = followUpsFor(rt.ctx, "file-123-maple");
    expect(draft).toMatchObject({
      status: "draft",
      writtenBy: "Pat Processor",
      approver: "Cleo Closer",
      sentOn: null,
    });
    expect(draft?.to).toMatch(/HOA Manager/);
    expect(followUpsFor(rt.ctx, "file-310-birch")).toEqual([]);
  });

  it("lists what waits on a person, closable only where a note is enough", () => {
    const items = openItemsFor(rt.ctx, "file-123-maple");
    expect(items.some((i) => i.reason === "approve")).toBe(false);
    expect(items.find((i) => i.id.startsWith("queue:flag:"))?.closable).toBe(false);
    expect(items.find((i) => i.id.endsWith(":hoa-letter"))?.closable).toBe(true);
  });

  it("picks the document to review: the one asked for, else the one with most waiting", () => {
    expect(reviewDocumentId(rt.ctx, "file-123-maple")).toBe("doc-payoff-maple");
    expect(reviewDocumentId(rt.ctx, "file-123-maple", "doc-payoff-maple")).toBe("doc-payoff-maple");
    expect(reviewDocumentId(rt.ctx, "file-123-maple", "doc-not-read")).toBe("doc-payoff-maple");
    expect(reviewDocumentId(rt.ctx, "file-310-birch")).toBeNull();
  });
});

describe("activity", () => {
  it("lists a file's own history, newest first, in plain sentences", () => {
    const entries = fileActivity(rt.ctx, "file-123-maple");
    expect(entries.length).toBeGreaterThan(3);
    expect(entries.map((e) => e.at)).toEqual([...entries.map((e) => e.at)].sort().reverse());
    expect(
      entries.some(
        (e) => e.actor === "assistant" && /^Read the payoff letter three times/.test(e.text),
      ),
    ).toBe(true);
    expect(fileActivity(rt.ctx, "file-123-maple", 2)).toHaveLength(2);
  });

  it("summarises what the assistant did, with the file or 'for a person to sort'", () => {
    const events = overnightEvents(rt.ctx);
    expect(events).toHaveLength(5);
    expect(events.map((e) => e.what)).toContain("Held an email");
    expect(events.find((e) => e.what === "Held an email")).toMatchObject({
      tone: "danger",
      where: "for a person to sort",
    });
    expect(events.find((e) => e.what === "Read a document")?.where).toBe("for 123 Maple St");
  });
});
