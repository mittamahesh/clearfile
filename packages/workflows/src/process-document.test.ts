import { type ExtractedValue, RecordedTransport } from "@clearfile/ai";
import { type Document, testDeps } from "@clearfile/core";
import { type DocumentFixture, getDocument } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { attachmentFromFixture, fixtureMail } from "./adapters";
import { recordReads } from "./demo-recordings";
import { uploadDocument } from "./intake";
import { evaluateFileRelease, recordCallBack, verifyNewInstructions } from "./money";
import { afterReading, processDocument, toCoreValue } from "./process-document";
import { processInbound } from "./process-inbound";
import { openQueue } from "./queue-sync";
import { createDemoRuntime } from "./runtime";

function modified(
  id: string,
  from: string,
  change: (lines: string[]) => string[],
): DocumentFixture {
  const base = getDocument(from);
  return { ...base, id, pages: base.pages.map((p) => ({ ...p, lines: change([...p.lines]) })) };
}

/** Uploads a changed copy of a fixture to a file and records the three reads for it. */
function addVariant(
  rt: ReturnType<typeof createDemoRuntime>,
  transport: RecordedTransport,
  fileId: string,
  variant: DocumentFixture,
  tweaks: Parameters<typeof recordReads>[2] = {},
): void {
  const up = uploadDocument(rt.ctx, rt.actAs("processor"), fileId, attachmentFromFixture(variant));
  expect(up.ok).toBe(true);
  recordReads(transport, variant, tweaks);
}

const aiValue = (over: Partial<ExtractedValue>): ExtractedValue => ({
  field: "payoff_amount",
  value: "212400.18",
  quote: "Total payoff amount: $212,400.18",
  page: 1,
  status: "accepted",
  candidates: [],
  reason: "",
  ...over,
});

describe("toCoreValue", () => {
  const doc: Document = {
    id: "d",
    tenantId: "t",
    fileId: "f",
    kind: "payoff-letter",
    pages: [["Total payoff amount: $212,400.18"]],
  };

  it("keeps an accepted value whose quote is on the page", () => {
    expect(toCoreValue(doc, aiValue({}))).toMatchObject({ status: "accepted", value: "212400.18" });
  });

  it("downgrades an accepted value whose quote is not on its page to unknown", () => {
    const moved = toCoreValue(doc, aiValue({ quote: "Total payoff amount: $9.00" }));
    expect(moved).toMatchObject({ status: "unknown", value: null });
  });

  it("never carries a value for a read that needs a person", () => {
    const value = toCoreValue(
      doc,
      aiValue({ status: "needs-human", value: null, quote: null, page: null }),
    );
    expect(value).toEqual({ value: null, quote: "", page: 1, status: "needs-human" });
  });

  it("treats an accepted value with no quote as unknown", () => {
    expect(toCoreValue(doc, aiValue({ quote: null })).status).toBe("unknown");
  });
});

describe("processDocument", () => {
  it("refuses a document that is not there, or that the AI cannot read", async () => {
    const rt = createDemoRuntime({ env: {} });
    expect(await processDocument(rt.ctx, "nope", rt.transport)).toEqual({
      ok: false,
      reason: "Document not found",
    });
    await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
    const note = await processDocument(rt.ctx, "doc-email-email-oak-hoa", rt.transport);
    expect(note.ok).toBe(false);
  });

  it("marks every field unknown when the model is down, and satisfies nothing", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
    const empty = new RecordedTransport();
    const read = await processDocument(rt.ctx, "doc-hoa-oak", empty);
    if (!read.ok) throw new Error(read.reason);
    expect(Object.values(read.value.fields).map((f) => f.value.status)).toEqual([
      "unknown",
      "unknown",
      "unknown",
      "unknown",
    ]);
    expect(rt.ctx.store.requirements.get(rt.ctx.tenantId, "file-48-oak:hoa-letter")?.status).toBe(
      "open",
    );
    expect(openQueue(rt.ctx).some((q) => q.reason.includes("hoa-statement.monthly_dues"))).toBe(
      true,
    );
  });

  it("satisfies the requirement when every field is accepted", async () => {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-oak-hoa"), rt.transport);
    await processDocument(rt.ctx, "doc-hoa-oak", rt.transport);
    expect(rt.ctx.store.requirements.get(rt.ctx.tenantId, "file-48-oak:hoa-letter")).toMatchObject({
      status: "satisfied",
      satisfiedByDocumentId: "doc-hoa-oak",
    });
  });

  it("does not flag a payoff close to the estimate, and says 'below' when it is lower", async () => {
    const rt = createDemoRuntime({ env: {} });
    const t = new RecordedTransport();
    const lower = modified("doc-payoff-lower", "doc-payoff-maple", (lines) =>
      lines.map((l) => l.replace("$212,400.18", "$209,000.00")),
    );
    addVariant(rt, t, "file-123-maple", lower);
    await processDocument(rt.ctx, lower.id, t);
    expect(openQueue(rt.ctx).some((q) => q.reason.includes("below the $210,500.00 estimate"))).toBe(
      true,
    );

    const near = modified("doc-payoff-near", "doc-payoff-maple", (lines) =>
      lines.map((l) => l.replace("$212,400.18", "$210,600.00")),
    );
    addVariant(rt, t, "file-123-maple", near);
    await processDocument(rt.ctx, near.id, t);
    expect(rt.ctx.ledger.flags["flag:doc-payoff-near:payoff-variance"]).toBeUndefined();
  });

  it("flags a routing number that fails its check digit and leaves it unchanged", async () => {
    const rt = createDemoRuntime({ env: {} });
    const t = new RecordedTransport();
    const bad = modified("doc-payoff-badroute", "doc-payoff-maple", (lines) =>
      lines.map((l) => l.replace("135792461", "135792462")),
    );
    addVariant(rt, t, "file-123-maple", bad);
    await processDocument(rt.ctx, bad.id, t);
    const flag = rt.ctx.ledger.flags["flag:doc-payoff-badroute:routing-invalid"];
    expect(flag?.owner).toBe("closer");
    expect(rt.ctx.ledger.readings[bad.id]?.fields.routing_number?.value.value).toBe("135792462");
  });

  it("flags a contract whose closing date differs from the file", async () => {
    const rt = createDemoRuntime({ env: {} });
    const t = new RecordedTransport();
    const contract = modified("doc-contract-date", "doc-contract-birch", (lines) =>
      lines.map((l) => l.replace(/Closing date:.*/, "Closing date: January 11, 2027")),
    );
    addVariant(rt, t, "file-310-birch", contract);
    await processDocument(rt.ctx, contract.id, t);
    expect(rt.ctx.ledger.flags["flag:doc-contract-date:closing-date-differs"]?.reason).toContain(
      "Jan 11, 2027 but the file says Jan 8, 2027",
    );
  });

  describe("wire instructions", () => {
    it("treats instructions that match the verified ones as no change", async () => {
      const rt = createDemoRuntime({ env: {} });
      await processDocument(rt.ctx, "doc-wire-maple-original", rt.transport);
      const state = rt.ctx.ledger.instructions["file-123-maple"];
      expect(state?.changePending).toBe(false);
      expect(state?.requested).toEqual({
        payeeName: "Harbor Mortgage Servicing",
        routingNumber: "135792461",
        accountNumber: "****9082",
      });
    });

    it("raises its own queue item for a change that did not arrive by email", async () => {
      const rt = createDemoRuntime({ env: {} });
      const up = uploadDocument(
        rt.ctx,
        rt.actAs("processor"),
        "file-123-maple",
        attachmentFromFixture(getDocument("doc-wire-maple-changed")),
      );
      expect(up.ok).toBe(true);
      await processDocument(rt.ctx, "doc-wire-maple-changed", rt.transport);
      expect(rt.ctx.ledger.instructions["file-123-maple"]?.changePending).toBe(true);
      expect(
        openQueue(rt.ctx).some((q) => q.id === "queue:instructions-changed:doc-wire-maple-changed"),
      ).toBe(true);
    });

    it("a second change makes an older call-back not count: a new call is needed after it", async () => {
      const rt = createDemoRuntime({ env: {}, deps: testDeps("2026-12-17T09:00:00.000Z") });
      const t = new RecordedTransport();
      const maple = "file-123-maple";
      const cleo = rt.actAs("closer");
      const callCheck = () => {
        const gate = evaluateFileRelease(rt.ctx, maple);
        if (!gate.ok) throw new Error(gate.reason);
        return gate.value.decision.checks.find((c) => c.name === "call-back-verified")?.status;
      };

      // A first change arrives, and a person phones the number on file.
      const first = modified("doc-wire-second-a", "doc-wire-maple-changed", (l) => l);
      addVariant(rt, t, maple, first);
      await processDocument(rt.ctx, first.id, t);
      expect(recordCallBack(rt.ctx, cleo, maple, "555-010-0142").ok).toBe(true);
      expect(callCheck()).toBe("pass");

      // A second, different change arrives after that call. The call was about the first one.
      const second = modified("doc-wire-second-b", "doc-wire-maple-changed", (lines) =>
        lines.map((l) => l.replace("4417", "7731")),
      );
      addVariant(rt, t, maple, second);
      await processDocument(rt.ctx, second.id, t);
      const state = rt.ctx.ledger.instructions[maple];
      expect(state?.requested?.accountNumber).toBe("****7731");
      expect(Date.parse(state?.changedAt ?? "")).toBeGreaterThan(
        Date.parse(state?.callBack?.at ?? ""),
      );
      expect(callCheck()).toBe("held");
      expect(verifyNewInstructions(rt.ctx, cleo, maple)).toEqual({
        ok: false,
        reason: "The call-back was made before the latest change",
      });

      // A call after the second change is what it takes.
      recordCallBack(rt.ctx, cleo, maple, "555-010-0142");
      expect(verifyNewInstructions(rt.ctx, cleo, maple)).toMatchObject({ ok: true });
    });

    it("reading the same instructions again does not start a new change", async () => {
      const rt = createDemoRuntime({ env: {}, deps: testDeps("2026-12-17T09:00:00.000Z") });
      const t = new RecordedTransport();
      const first = modified("doc-wire-again", "doc-wire-maple-changed", (l) => l);
      addVariant(rt, t, "file-123-maple", first);
      await processDocument(rt.ctx, first.id, t);
      const at = rt.ctx.ledger.instructions["file-123-maple"]?.changedAt;
      afterReading(rt.ctx, first.id);
      expect(rt.ctx.ledger.instructions["file-123-maple"]?.changedAt).toBe(at);
    });

    it("holds when a digit cannot be read: nothing is requested, nothing is guessed", async () => {
      const rt = createDemoRuntime({ env: {} });
      const t = new RecordedTransport();
      const smudged = modified("doc-wire-smudged", "doc-wire-maple-changed", (lines) =>
        lines.map((l) => l.replace("135792461", "13579?461")),
      );
      addVariant(rt, t, "file-123-maple", smudged);
      await processDocument(rt.ctx, smudged.id, t);
      const state = rt.ctx.ledger.instructions["file-123-maple"];
      expect(state).toMatchObject({ requested: null, changePending: true });
    });

    it("records first-time instructions on a file with nothing verified, without a change", async () => {
      const rt = createDemoRuntime({ env: {} });
      const t = new RecordedTransport();
      const first = modified("doc-wire-first", "doc-wire-maple-changed", (l) => l);
      addVariant(rt, t, "file-48-oak", first);
      await processDocument(rt.ctx, first.id, t);
      const state = rt.ctx.ledger.instructions["file-48-oak"];
      expect(state).toMatchObject({ verified: null, changePending: false });
      expect(state?.requested?.accountNumber).toBe("****4417");
    });
  });
});
