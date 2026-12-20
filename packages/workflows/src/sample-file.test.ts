import { RecordedTransport } from "@clearfile/ai";
import { buildSampleFile } from "@clearfile/fixtures";
import { describe, expect, it } from "vitest";
import { evaluateFileRelease } from "./money";
import { openQueue } from "./queue-sync";
import { resaleOf } from "./resale";
import { createDemoRuntime } from "./runtime";
import {
  createSampleFile,
  findSampleFile,
  isSampleFile,
  removeSampleFile,
  SAMPLE_LABEL,
} from "./sample-file";

const TODAY = "2026-12-17";
const set = buildSampleFile(TODAY);

async function sampleIn() {
  const rt = createDemoRuntime({ env: {} });
  const made = await createSampleFile(rt.ctx, rt.actAs("processor"), set);
  if (!made.ok) throw new Error(made.reason);
  return { rt, fileId: made.value.fileId, made };
}

describe("createSampleFile", () => {
  it("opens one file in the office, labelled as the sample, from recorded answers", async () => {
    const { rt, fileId, made } = await sampleIn();
    expect(made.value.created).toBe(true);
    expect(isSampleFile(rt.ctx, fileId)).toBe(true);
    expect(isSampleFile(rt.ctx, "file-123-maple")).toBe(false);
    expect(findSampleFile(rt.ctx)).toBe(fileId);
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, fileId);
    expect(file).toMatchObject({
      address: "481 Juniper Row, Exampleton, TX 78999",
      state: "TX",
      stage: "requirements",
      closingDate: "2026-12-26",
    });
    expect(file?.parties.map((p) => `${p.role}:${p.name}`)).toEqual([
      "buyer:Rowan Vale",
      "seller:Imani Okafor",
      "payoffLender:Cedarline Mortgage Servicing",
    ]);
    expect(SAMPLE_LABEL).toBe("Sample file (synthetic)");
  });

  it("reads every document with all three reads agreeing, and asks the live model for nothing", async () => {
    const live = createDemoRuntime({ env: {} });
    const spy = new RecordedTransport();
    const rt = { ...live, mode: "live" as const, transport: spy };
    const made = await createSampleFile(rt.ctx, rt.actAs("processor"), set);
    expect(made.ok).toBe(true);
    expect(spy.calls).toEqual([]);
    const readings = Object.values(rt.ctx.ledger.readings).filter((r) =>
      r.fileId.includes("-new-"),
    );
    expect(readings.map((r) => r.aiKind).sort()).toEqual([
      "assessor-record",
      "commitment",
      "lien-search-report",
      "payoff-letter",
      "purchase-contract",
      "tax-bill",
      "wire-instructions",
    ]);
    for (const reading of readings) {
      expect(reading.reads.every((read) => read.ok)).toBe(true);
      for (const [key, field] of Object.entries(reading.fields)) {
        expect(field.value.status, `${reading.aiKind}.${key}`).toBe("accepted");
      }
    }
  });

  it("shows the payoff above the estimate, held wire, a late requirement and the HOA flags", async () => {
    const { rt, fileId } = await sampleIn();
    const items = openQueue(rt.ctx).filter((item) => item.fileId === fileId);
    const reasons = items.map((item) => item.reason).join("\n");
    expect(reasons).toContain("Payoff $203,917.46 is $5,517.46 above the $198,400.00 estimate");
    expect(reasons).toContain("Wire instructions differ from the verified ones");
    expect(reasons).toMatch(/Overdue since 2026-12-12: HOA payoff and status letter/);

    const gate = evaluateFileRelease(rt.ctx, fileId);
    if (!gate.ok) throw new Error(gate.reason);
    expect(gate.value.decision.canRelease).toBe(false);
    expect(gate.value.open.map((o) => o.check.name)).toContain("instructions-unchanged");
    expect(gate.value.requestedLastFour).toBe("2058");
    expect(gate.value.verifiedLastFour).toBe("7316");

    const resale = resaleOf(rt.ctx, fileId);
    expect(resale?.reading.certificate.total_due_unpaid?.value).toBe("1250.00");
    expect(resale?.reading.certificate.special_assessment?.value).toContain("$1,800.00");
    expect(resale?.reading.fees.length).toBeGreaterThan(0);
  });

  it("says the same thing as the PDFs: lines are copied, not paraphrased", () => {
    const wire = set.documents.find((d) => d.key === "wire");
    const payoff = set.documents.find((d) => d.key === "payoff");
    expect(wire?.pages.flat()).toContain("Account ending: 2058");
    expect(payoff?.pages.flat()).toContain("Account ending: 2058");
  });

  it("is the same file when asked twice, and nothing is added", async () => {
    const { rt, fileId } = await sampleIn();
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const again = await createSampleFile(rt.ctx, rt.actAs("closer"), set);
    expect(again).toEqual({ ok: true, value: { fileId, created: false } });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
  });

  it("refuses a client link, and leaves nothing behind", async () => {
    const rt = createDemoRuntime({ env: {} });
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const made = await createSampleFile(rt.ctx, rt.users.client, set);
    expect(made).toEqual({ ok: false, reason: "A client cannot start a file" });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
  });

  it("takes the half-made file away again when the contract cannot start it", async () => {
    const rt = createDemoRuntime({ env: {} });
    const broken = {
      ...set,
      documents: set.documents.map((doc) =>
        doc.key === "contract"
          ? { ...doc, pages: [["A contract with nothing printed on it"]] }
          : doc,
      ),
    };
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const readings = Object.keys(rt.ctx.ledger.readings).length;
    const made = await createSampleFile(rt.ctx, rt.actAs("processor"), broken);
    expect(made).toMatchObject({ ok: false });
    expect(made.ok ? "" : made.reason).toContain("Settle these contract fields first");
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
    expect(Object.keys(rt.ctx.ledger.readings)).toHaveLength(readings);
    expect(findSampleFile(rt.ctx)).toBeNull();
  });

  it("refuses a set with no documents", async () => {
    const rt = createDemoRuntime({ env: {} });
    const made = await createSampleFile(rt.ctx, rt.actAs("processor"), { ...set, documents: [] });
    expect(made).toEqual({ ok: false, reason: "The sample has no contract" });
    expect(findSampleFile(rt.ctx)).toBeNull();
  });
});

describe("removeSampleFile", () => {
  it("removes the sample and everything it brought, and nothing else", async () => {
    const rt = createDemoRuntime({ env: {} });
    const before = {
      files: rt.ctx.store.files.list(rt.ctx.tenantId).map((f) => f.id),
      docs: rt.ctx.store.documents.list(rt.ctx.tenantId).length,
      reqs: rt.ctx.store.requirements.list(rt.ctx.tenantId).length,
      readings: Object.keys(rt.ctx.ledger.readings).length,
      queue: openQueue(rt.ctx).length,
    };
    const made = await createSampleFile(rt.ctx, rt.actAs("processor"), set);
    if (!made.ok) throw new Error(made.reason);
    const { fileId } = made.value;
    const removed = removeSampleFile(rt.ctx, rt.actAs("processor"), fileId);
    expect(removed).toEqual({ ok: true, value: "The sample file was removed." });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId).map((f) => f.id)).toEqual(before.files);
    expect(rt.ctx.store.documents.list(rt.ctx.tenantId)).toHaveLength(before.docs);
    expect(rt.ctx.store.requirements.list(rt.ctx.tenantId)).toHaveLength(before.reqs);
    expect(Object.keys(rt.ctx.ledger.readings)).toHaveLength(before.readings);
    expect(openQueue(rt.ctx)).toHaveLength(before.queue);
    expect(rt.ctx.ledger.instructions[fileId]).toBeUndefined();
    expect(resaleOf(rt.ctx, fileId)).toBeUndefined();
    expect(findSampleFile(rt.ctx)).toBeNull();
    const actions = rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action);
    expect(actions).toContain("sample.created");
    expect(actions.at(-1)).toBe("sample.removed");
    // It can be made again after it was removed.
    const again = await createSampleFile(rt.ctx, rt.actAs("processor"), set);
    expect(again.ok && again.value.created).toBe(true);
  });

  it("will not remove a real file, a missing file, or act for a client", async () => {
    const { rt, fileId } = await sampleIn();
    const processor = rt.actAs("processor");
    expect(removeSampleFile(rt.ctx, processor, "file-123-maple")).toEqual({
      ok: false,
      reason: "Only the sample file can be removed this way",
    });
    expect(removeSampleFile(rt.ctx, processor, "file-nope")).toEqual({
      ok: false,
      reason: "File not found",
    });
    expect(removeSampleFile(rt.ctx, rt.users.client, fileId)).toEqual({
      ok: false,
      reason: "A client cannot remove a file",
    });
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, "file-123-maple")).toBeDefined();
    expect(findSampleFile(rt.ctx)).toBe(fileId);
  });
});
