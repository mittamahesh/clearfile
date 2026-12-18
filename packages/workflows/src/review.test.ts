import { buildChecklist } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { fixtureMail } from "./adapters";
import { processDocument } from "./process-document";
import { processInbound } from "./process-inbound";
import { openQueue } from "./queue-sync";
import { resolveField, resolveReview } from "./review";
import { createDemoRuntime } from "./runtime";
import { buildSettlement } from "./settlement";
import { addUploadedPdf } from "./uploads";

async function cedarReady() {
  const rt = createDemoRuntime({ env: {} });
  await processInbound(rt.ctx, fixtureMail("email-cedar-payoff-by-loan"), rt.transport);
  await processDocument(rt.ctx, "doc-payoff-cedar", rt.transport);
  return rt;
}

describe("resolveField on a choice", () => {
  it("takes only an answer the document can give", async () => {
    const rt = createDemoRuntime({ env: {} });
    const pat = rt.actAs("processor");
    const added = addUploadedPdf(rt.ctx, pat, {
      fileId: "file-123-maple",
      aiKind: "lien-search-report",
      fileName: "liens.pdf",
      pages: [["PERMITS", "NO OPEN PERMITS"]],
    });
    if (!added.ok) throw new Error(added.reason);
    const id = added.value.documentId;
    const nothing = {
      complete: async () => ({ text: '{"fields":{}}', usage: { inputTokens: 0, outputTokens: 0 } }),
    };
    await processDocument(rt.ctx, id, nothing);
    expect(resolveField(rt.ctx, pat, id, "permit_status", "maybe")).toEqual({
      ok: false,
      reason: "Choose one of the listed answers",
    });
    expect(
      resolveField(rt.ctx, pat, id, "permit_status", "no-open-permits", "read the page"),
    ).toEqual({
      ok: true,
      value: "no-open-permits",
    });
    expect(rt.ctx.ledger.readings[id]?.fields.permit_status?.value).toMatchObject({
      status: "accepted",
      value: "no-open-permits",
    });
  });
});

describe("resolveField", () => {
  it("lets a person supply a smudged routing number only if it passes the check digit", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    expect(resolveField(rt.ctx, pat, "doc-payoff-cedar", "routing_number", "135792462")).toEqual({
      ok: false,
      reason: "That routing number fails its check digit",
    });
    const done = resolveField(
      rt.ctx,
      pat,
      "doc-payoff-cedar",
      "routing_number",
      " 135792461 ",
      "read it off the scan",
    );
    expect(done).toEqual({ ok: true, value: "135792461" });
    const field = rt.ctx.ledger.readings["doc-payoff-cedar"]?.fields.routing_number;
    expect(field?.value).toMatchObject({
      status: "accepted",
      value: "135792461",
      quote: "Entered by Pat Processor",
    });
    expect(field?.resolvedBy?.note).toBe("read it off the scan");
    expect(field?.ai.candidates.length).toBeGreaterThan(0);
    expect(openQueue(rt.ctx).some((q) => q.reason.includes("routing_number"))).toBe(false);
  });

  it("refuses an empty value, an unknown field, a client link and a bad shape", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    const say = (user: typeof pat, field: string, value: string) =>
      resolveField(rt.ctx, user, "doc-payoff-cedar", field, value);
    expect(say(pat, "routing_number", "  ")).toMatchObject({ ok: false });
    expect(say(pat, "nope", "1")).toEqual({ ok: false, reason: "That field was not read" });
    expect(say(rt.users.client, "routing_number", "135792461")).toMatchObject({ ok: false });
    expect(say(pat, "payoff_amount", "lots")).toEqual({
      ok: false,
      reason: "Enter an amount like 212400.18",
    });
    expect(say(pat, "good_through_date", "2027-02-30")).toMatchObject({ ok: false });
    expect(say(pat, "account_last_four", "77")).toEqual({
      ok: false,
      reason: "Enter exactly four digits",
    });
    expect(resolveField(rt.ctx, pat, "missing-doc", "x", "1")).toMatchObject({ ok: false });
  });

  it("accepts plain text and good dates, amounts and last-four values", async () => {
    const rt = await cedarReady();
    const pat = rt.actAs("processor");
    for (const [field, value] of [
      ["payee_name", "Lakeside Federal"],
      ["good_through_date", "2027-01-12"],
      ["payoff_amount", "305112.37"],
      ["account_last_four", "7716"],
    ] as const) {
      expect(resolveField(rt.ctx, pat, "doc-payoff-cedar", field, value).ok).toBe(true);
    }
  });
});

describe("resolveReview", () => {
  it("closes a review item with a note, and refuses without one", async () => {
    const rt = await cedarReady();
    const cleo = rt.actAs("closer");
    const conflict = openQueue(rt.ctx).find((q) => q.reason.includes("routing_number"));
    expect(resolveReview(rt.ctx, cleo, conflict?.id ?? "", " ")).toEqual({
      ok: false,
      reason: "Closing an item needs a short note",
    });
    expect(resolveReview(rt.ctx, cleo, conflict?.id ?? "", "Called the lender").ok).toBe(true);
    expect(openQueue(rt.ctx).some((q) => q.id === conflict?.id)).toBe(false);
  });

  it("refuses an unknown item and a client link", async () => {
    const rt = await cedarReady();
    expect(resolveReview(rt.ctx, rt.actAs("closer"), "queue:nope", "x")).toEqual({
      ok: false,
      reason: "Queue item not found",
    });
    const any = openQueue(rt.ctx)[0]?.id ?? "";
    expect(resolveReview(rt.ctx, rt.users.client, any, "x").ok).toBe(false);
  });
});

describe("resolveField on the contract's closing date", () => {
  const BIRCH = "file-310-birch";

  async function birchRead() {
    const rt = createDemoRuntime({ env: {} });
    await processInbound(rt.ctx, fixtureMail("email-birch-contract"), rt.transport);
    await processDocument(rt.ctx, "doc-contract-birch", rt.transport);
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH);
    if (file === undefined) throw new Error("no file");
    for (const req of buildChecklist(file)) rt.ctx.store.requirements.put(rt.ctx.tenantId, req);
    return rt;
  }

  it("moves the file's closing date, its due dates and the clock, and audits the change", async () => {
    const rt = await birchRead();
    const before = rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate;
    const done = resolveField(
      rt.ctx,
      rt.actAs("processor"),
      "doc-contract-birch",
      "closing_date",
      "2027-01-15",
    );
    expect(done.ok).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate).toBe("2027-01-15");
    const requirements = rt.ctx.store.requirements
      .list(rt.ctx.tenantId)
      .filter((r) => r.fileId === BIRCH);
    expect(requirements.find((r) => r.code === "commitment")?.dueAt).toBe("2026-12-25");
    expect(requirements.find((r) => r.code === "closing-attendees")?.dueAt).toBe("2027-01-13");
    const clock = buildSettlement(rt.ctx, BIRCH);
    expect(clock.ok && clock.value.closingDate).toBe("2027-01-15");
    const changed = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "file.closing-date-changed");
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ before, after: "2027-01-15", subject: { id: BIRCH } });
  });

  it("keeps a requirement's status and what satisfied it when only its due date moves", async () => {
    const rt = await birchRead();
    const contract = rt.ctx.store.requirements.get(rt.ctx.tenantId, `${BIRCH}:purchase-contract`);
    if (contract === undefined) throw new Error("no requirement");
    rt.ctx.store.requirements.put(rt.ctx.tenantId, {
      ...contract,
      status: "satisfied",
      satisfiedByDocumentId: "doc-contract-birch",
    });
    resolveField(rt.ctx, rt.actAs("processor"), "doc-contract-birch", "closing_date", "2027-01-15");
    expect(
      rt.ctx.store.requirements.get(rt.ctx.tenantId, `${BIRCH}:purchase-contract`),
    ).toMatchObject({
      status: "satisfied",
      satisfiedByDocumentId: "doc-contract-birch",
      dueAt: "2026-12-16",
    });
  });

  it("writes nothing extra when the chosen date is the one already on the file", async () => {
    const rt = await birchRead();
    const current = rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate ?? "";
    resolveField(rt.ctx, rt.actAs("processor"), "doc-contract-birch", "closing_date", current);
    expect(
      rt.ctx.audit.list(rt.ctx.tenantId).some((e) => e.action === "file.closing-date-changed"),
    ).toBe(false);
  });

  it("leaves the closing date alone for any other field, and for a reading with no file", async () => {
    const rt = await birchRead();
    const before = rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate;
    resolveField(
      rt.ctx,
      rt.actAs("processor"),
      "doc-contract-birch",
      "purchase_price",
      "415000.00",
    );
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate).toBe(before);
    const reading = rt.ctx.ledger.readings["doc-contract-birch"];
    if (reading) reading.fileId = "ghost";
    expect(
      resolveField(
        rt.ctx,
        rt.actAs("processor"),
        "doc-contract-birch",
        "closing_date",
        "2027-02-02",
      ).ok,
    ).toBe(true);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, BIRCH)?.closingDate).toBe(before);
  });
});
