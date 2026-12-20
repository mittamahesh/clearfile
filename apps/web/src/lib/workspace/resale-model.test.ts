import { createDemoRuntime, enterResaleValue, resaleOf } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { readSampleResale } from "./resale-commands";
import { buildResaleModel } from "./resale-model";
import { PERIOD_LABEL, showValue } from "./resale-rows";

const FILE = "file-123-maple";
const TODAY = "2026-12-17";

async function readOnDemo() {
  const rt = createDemoRuntime({ env: {} });
  const pat = rt.actAs("processor");
  const done = await readSampleResale(rt, pat, FILE);
  if (!done.ok) throw new Error(done.message);
  return { rt, pat };
}

describe("buildResaleModel", () => {
  it("is empty, with the right to upload, before anything is read", () => {
    const rt = createDemoRuntime({ env: {} });
    const model = buildResaleModel(rt.ctx, FILE, rt.actAs("processor"), TODAY);
    expect(model).toMatchObject({
      summary: null,
      mayUpload: true,
      mayEnter: false,
      flags: [],
      policies: [],
    });
    expect(buildResaleModel(rt.ctx, "nope", rt.actAs("processor"), TODAY)).toBeNull();
    expect(buildResaleModel(rt.ctx, FILE, rt.actAs("client"), TODAY)?.mayUpload).toBe(false);
  });

  it("shows the certificate with a quote and page for every settled value", async () => {
    const { rt, pat } = await readOnDemo();
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    expect(model?.summary).toMatchObject({
      fileName: expect.stringContaining("Sample Ridge"),
      scanPages: 0,
    });
    expect(model?.summary?.items).toBe(model?.certificate.length);
    const amount = model?.certificate.find((row) => row.path === "cert.regular_assessment_amount");
    expect(amount).toMatchObject({
      display: "$250.00",
      stateLabel: "Two reads agree",
      tone: "clear",
      page: 2,
    });
    expect(amount?.quote).toContain("$250.00");
    const refusal = model?.certificate.find((row) => row.path === "cert.first_refusal");
    expect(refusal).toMatchObject({ display: "No", choices: ["yes", "no"], mayEnter: true });
    const period = model?.certificate.find((row) => row.path === "cert.regular_assessment_period");
    expect(period?.display).toBe("Quarterly");
    for (const row of model?.certificate ?? []) {
      if (row.state === "accepted") expect(row.quote !== null && row.page !== null).toBe(true);
    }
  });

  it("shows unknown as unknown, never as zero", async () => {
    const { rt, pat } = await readOnDemo();
    const record = resaleOf(rt.ctx, FILE);
    if (record === undefined) throw new Error("nothing read");
    record.reading.certificate.special_assessment = {
      field: "special_assessment",
      value: null,
      quote: null,
      page: null,
      status: "unknown",
      candidates: [],
      reason: "No read found a legible value. A person must supply it.",
    };
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    const unknown = model?.certificate.filter((row) => row.state === "unknown") ?? [];
    expect(unknown.length).toBeGreaterThan(0);
    for (const row of unknown) {
      expect(row.display).toBe("Unknown");
      expect(row.quote).toBeNull();
    }
    expect(JSON.stringify(model)).not.toContain("$0.00");
  });

  it("marks expired and expiring policies by today's date and the closing date", async () => {
    const { rt, pat } = await readOnDemo();
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    const byLabel = Object.fromEntries((model?.policies ?? []).map((p) => [p.label, p.status]));
    expect(byLabel.Property).toMatchObject({ code: "expired", label: "Expired", tone: "held" });
    expect(byLabel["General liability"]).toMatchObject({ code: "expiring-soon", tone: "review" });
    expect(byLabel["Umbrella or excess"]).toMatchObject({ code: "in-force", tone: "clear" });
    const later = buildResaleModel(rt.ctx, FILE, pat, "2027-02-01");
    expect(later?.policies.find((p) => p.label === "General liability")?.status.code).toBe(
      "expired",
    );
  });

  it("lists fees with a total, and the checklist as seen or not seen", async () => {
    const { rt, pat } = await readOnDemo();
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    expect(model?.fees.total).toBe("$375.00");
    expect(model?.fees.rows).toHaveLength(3);
    expect(model?.checklist.map((row) => row.statusLabel)).toContain("Not seen in this package");
    expect(JSON.stringify(model?.checklist)).not.toMatch(/missing/i);
    expect(model?.checklist.find((row) => row.kind === "bylaws")).toMatchObject({
      statusLabel: "Seen",
      tone: "clear",
    });
  });

  it("carries the flags, with evidence quotes and the phone rule", async () => {
    const { rt, pat } = await readOnDemo();
    const flags = buildResaleModel(rt.ctx, FILE, pat, TODAY)?.flags ?? [];
    expect(new Set(flags.map((f) => f.id)).size).toBe(flags.length);
    const address = flags.find((f) => f.code === "payment-address-differs");
    expect(address).toMatchObject({ tone: "held", severityLabel: "Look at this first" });
    expect(address?.detail).toContain("Verify by phone to a number you already trust");
    expect(address?.evidence.map((e) => e.page)).toEqual([2, 7]);
    expect(address?.evidence.every((e) => e.quote !== null)).toBe(true);
    const total = flags.find((f) => f.code === "total-due-over-one-period");
    expect(total?.evidence.map((e) => e.display)).toContain("$1,250.00");
    expect(flags.find((f) => f.code === "duplicate-pages")?.tone).toBe("waiting");
  });

  it("shows a person's entry with who, when and the note, and lets the checks use it", async () => {
    const { rt, pat } = await readOnDemo();
    const entered = enterResaleValue(rt.ctx, pat, {
      fileId: FILE,
      path: "cert.total_due_unpaid",
      value: "200.00",
      note: "Ledger from the manager",
    });
    expect(entered.ok).toBe(true);
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    const row = model?.certificate.find((r) => r.path === "cert.total_due_unpaid");
    expect(row).toMatchObject({ display: "$200.00", state: "entered", quote: null });
    expect(row?.entry).toMatchObject({
      by: expect.stringContaining("Pat"),
      note: "Ledger from the manager",
      was: "$1,250.00",
    });
    expect(model?.flags.some((f) => f.code === "total-due-over-one-period")).toBe(false);
  });

  it("does not offer entry to a person who may not update", async () => {
    const { rt } = await readOnDemo();
    const model = buildResaleModel(rt.ctx, FILE, rt.actAs("client"), TODAY);
    expect(model?.mayEnter).toBe(false);
    expect(model?.certificate.every((row) => !row.mayEnter)).toBe(true);
  });

  it("does not use the placeholder closing date", async () => {
    const { rt, pat } = await readOnDemo();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, FILE);
    if (file === undefined) throw new Error("no file");
    rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, closingDate: "2099-12-31" });
    const model = buildResaleModel(rt.ctx, FILE, pat, TODAY);
    expect(model?.policies.find((p) => p.label === "General liability")?.status.code).toBe(
      "expiring-soon",
    );
  });
});

describe("showValue", () => {
  it("formats by kind and leaves what it cannot format as it came", () => {
    expect(showValue("money", "1250.00")).toBe("$1,250.00");
    expect(showValue("money", "n/a")).toBe("n/a");
    expect(showValue("date", "2026-12-01")).toMatch(/December 1, 2026|Dec 1, 2026/);
    expect(showValue("date", "soon")).toBe("soon");
    expect(showValue("yes-no", "yes")).toBe("Yes");
    expect(showValue("yes-no", "no")).toBe("No");
    expect(showValue("yes-no", "maybe")).toBe("maybe");
    expect(showValue("period", "quarterly")).toBe(PERIOD_LABEL.quarterly);
    expect(showValue("period", "weekly")).toBe("weekly");
    expect(showValue("text", "As printed")).toBe("As printed");
  });
});
