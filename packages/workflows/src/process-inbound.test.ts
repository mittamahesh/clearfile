import type { ModelTransport } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { fixtureMail, type InboundMail } from "./adapters";
import { fileSummaries, processInbound } from "./process-inbound";
import { openQueue } from "./queue-sync";
import { createDemoRuntime } from "./runtime";

const failing: ModelTransport = {
  complete: async () => {
    throw new Error("offline");
  },
};

const plainMail = (over: Partial<InboundMail> = {}): InboundMail => ({
  id: "mail-x",
  from: { name: "Someone", address: "someone@example.com" },
  subject: "Hello",
  body: "Nothing here.",
  receivedAt: "2026-12-17T08:00:00.000Z",
  attachments: [],
  ...over,
});

describe("processInbound", () => {
  it("attaches a clear match as a note and its attachments as documents", async () => {
    const rt = createDemoRuntime({ env: {} });
    const record = await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
    expect(record).toMatchObject({ outcome: "attached", fileId: "file-48-oak", queueItemId: null });
    expect(record.documentIds).toEqual(["doc-email-email-oak-hoa", "doc-hoa-oak"]);
    const note = rt.ctx.store.documents.get(rt.ctx.tenantId, "doc-email-email-oak-hoa");
    expect(note?.pages[0]?.[0]).toBe("Email: Statement of account for 48 Oak Ave");
    expect(rt.ctx.ledger.docMeta["doc-hoa-oak"]?.receivedAt).toBe("2026-12-15T14:10:00Z");
  });

  it("processes an email once: a second call returns the same record and adds nothing", async () => {
    const rt = createDemoRuntime({ env: {} });
    const first = await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport);
    const events = rt.ctx.audit.list(rt.ctx.tenantId).length;
    expect(await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport)).toBe(first);
    expect(rt.ctx.audit.list(rt.ctx.tenantId)).toHaveLength(events);
  });

  it("does not attach the same document twice", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-oak-tax"), rt.transport);
    const again = { ...fixtureMail("email-oak-tax"), id: "email-oak-tax-resend" };
    const record = await processInbound(rt.ctx, again, rt.transport);
    expect(record.outcome).toBe("needs-person");
    const taxDocs = rt.ctx.store.documents
      .list(rt.ctx.tenantId)
      .filter((d) => d.id === "doc-tax-oak");
    expect(taxDocs).toHaveLength(1);
  });

  it("sends the email to a person when the model cannot be used (fail closed)", async () => {
    const rt = createDemoRuntime({ env: {} });
    const record = await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), failing);
    expect(record.outcome).toBe("needs-person");
    expect(record.classification.modelOk).toBe(false);
    expect(record.documentIds).toEqual([]);
    expect(openQueue(rt.ctx)[0]?.severity).toBe("high");
  });

  it("names the closest files when an email is ambiguous", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-ambiguous-payoffs"), rt.transport);
    const queued = openQueue(rt.ctx).find((q) => q.id === "queue:inbox:email-ambiguous-payoffs");
    expect(queued?.reason).toContain("Closest:");
    expect(queued?.reason).toContain("Choose the file.");
    expect(queued?.fileId).toBe("unfiled");
    expect(rt.ctx.ledger.inbox["email-ambiguous-payoffs"]).toMatchObject({ fileId: null });
  });

  it("holds a wire change that matches no file, without touching any file's instructions", async () => {
    const rt = createDemoRuntime({ env: {} });
    const mail = plainMail({
      subject: "Our wire instructions have changed",
      body: "Please use our new bank account instead of the account on the old letter.",
    });
    const record = await processInbound(rt.ctx, mail, failing);
    expect(record).toMatchObject({ outcome: "held", fileId: null });
    expect(rt.ctx.ledger.instructions["file-123-maple"]?.changePending).toBe(false);
    expect(openQueue(rt.ctx).find((q) => q.id === "queue:inbox:mail-x")).toMatchObject({
      fileId: "unfiled",
      owner: "closer",
    });
  });

  it("gives the classifier only the facts it needs about each file", () => {
    const rt = createDemoRuntime({ env: {} });
    const maple = fileSummaries(rt.ctx).find((f) => f.id === "file-123-maple");
    expect(maple).toEqual({
      id: "file-123-maple",
      propertyAddress: "123 Maple St",
      parties: ["J. Rivera", "P. Okafor"],
      lender: "Harbor Mortgage",
      loanNumber: "HM-0048213",
      orderNumber: "MT-26-0101",
    });
  });

  it("copes with a file that has no order facts", () => {
    const rt = createDemoRuntime({ env: {} });
    delete rt.ctx.ledger.facts["file-9-cedar"];
    const cedar = fileSummaries(rt.ctx).find((f) => f.id === "file-9-cedar");
    expect(cedar).toMatchObject({ lender: null, loanNumber: null });
    expect(cedar).not.toHaveProperty("orderNumber");
  });
});
