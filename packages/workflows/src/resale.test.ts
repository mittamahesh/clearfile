import { RecordedTransport } from "@clearfile/ai";
import { describe, expect, it } from "vitest";
import { demoResalePackage } from "./demo-recordings";
import { enterResaleValue, RESALE_READ_FAILED_MESSAGE, readResale, resaleOf } from "./resale";
import { buildFacts } from "./resale-facts";
import { createDemoRuntime } from "./runtime";
import { exportWorkspace, importWorkspace } from "./snapshot";

const FILE = "file-123-maple";
const sample = demoResalePackage();

async function readDemo() {
  const rt = createDemoRuntime({ env: {} });
  const done = await readResale(rt.ctx, rt.actAs("processor"), rt.transport, FILE, sample);
  return { rt, done };
}

describe("readResale", () => {
  it("reads the package twice, keeps it on the file and audits who uploaded it", async () => {
    const { rt, done } = await readDemo();
    if (!done.ok) throw new Error(done.reason);
    expect(done.value.message).toMatch(/^Read twice\. \d+ of \d+ certificate items accepted/);
    const record = resaleOf(rt.ctx, FILE);
    expect(record).toMatchObject({
      fileId: FILE,
      fileName: sample.fileName,
      edits: {},
      scanPages: [],
    });
    expect(record?.pages).toEqual(sample.pages);
    const actions = rt.ctx.audit.list(rt.ctx.tenantId).map((event) => event.action);
    expect(actions).toContain("resale.uploaded");
    expect(actions).toContain("resale.read");
    expect(resaleOf(rt.ctx, "file-48-oak")).toBeUndefined();
  });

  it("replaces an earlier package on the same file, and the audit trail says so", async () => {
    const { rt } = await readDemo();
    await readResale(rt.ctx, rt.actAs("processor"), rt.transport, FILE, {
      ...sample,
      fileName: "second.pdf",
    });
    expect(resaleOf(rt.ctx, FILE)?.fileName).toBe("second.pdf");
    const uploads = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((event) => event.action === "resale.uploaded");
    expect(uploads.at(-1)?.before).toBe(`replaced ${sample.fileName}`);
  });

  it("says when pages were scans, and holds what was quoted from them", async () => {
    const rt = createDemoRuntime({ env: {} });
    const done = await readResale(rt.ctx, rt.actAs("processor"), rt.transport, FILE, {
      ...sample,
      scanPages: [2],
    });
    if (!done.ok) throw new Error(done.reason);
    expect(done.value.message).toContain("Values from scanned pages always wait for you.");
    expect(resaleOf(rt.ctx, FILE)?.scanPages).toEqual([2]);
    const amount = resaleOf(rt.ctx, FILE)?.reading.certificate.regular_assessment_amount;
    expect(amount).toMatchObject({ status: "needs-human", value: null });
  });

  it("refuses, and keeps nothing, when neither read answered", async () => {
    const rt = createDemoRuntime({ env: {} });
    const done = await readResale(
      rt.ctx,
      rt.actAs("processor"),
      new RecordedTransport(),
      FILE,
      sample,
    );
    expect(done).toEqual({ ok: false, reason: RESALE_READ_FAILED_MESSAGE });
    expect(resaleOf(rt.ctx, FILE)).toBeUndefined();
    expect(rt.ctx.audit.list(rt.ctx.tenantId).map((e) => e.action)).not.toContain(
      "resale.uploaded",
    );
  });

  it("refuses a person who may not upload, and a file that is not there", async () => {
    const rt = createDemoRuntime({ env: {} });
    const client = rt.actAs("client");
    expect(await readResale(rt.ctx, client, rt.transport, FILE, sample)).toMatchObject({
      ok: false,
    });
    expect(await readResale(rt.ctx, rt.actAs("processor"), rt.transport, "nope", sample)).toEqual({
      ok: false,
      reason: "File not found",
    });
  });

  it("survives being saved and loaded again", async () => {
    const { rt } = await readDemo();
    const back = importWorkspace(JSON.parse(JSON.stringify(exportWorkspace(rt.ctx))));
    expect(resaleOf(back, FILE)).toEqual(resaleOf(rt.ctx, FILE));
    expect(buildFacts(resaleOf(back, FILE) as never)).toEqual(
      buildFacts(resaleOf(rt.ctx, FILE) as never),
    );
  });

  it("loads a saved workspace that has no resale package at all", () => {
    const rt = createDemoRuntime({ env: {} });
    const snapshot = JSON.parse(JSON.stringify(exportWorkspace(rt.ctx)));
    expect(resaleOf(importWorkspace(snapshot), FILE)).toBeUndefined();
  });
});

describe("enterResaleValue", () => {
  const path = "cert.reserves";

  it("keeps a person's value beside the reading, with who, when and why", async () => {
    const { rt } = await readDemo();
    const entered = enterResaleValue(rt.ctx, rt.actAs("processor"), {
      fileId: FILE,
      path: "cert.regular_assessment_amount",
      value: "$300",
      note: "Read the page myself",
    });
    expect(entered).toEqual({ ok: true, value: "300.00" });
    const record = resaleOf(rt.ctx, FILE);
    expect(record?.edits["cert.regular_assessment_amount"]).toMatchObject({
      value: "300.00",
      note: "Read the page myself",
      was: "250.00",
    });
    const fact = buildFacts(record as never).certificate.regular_assessment_amount;
    expect(fact).toMatchObject({ value: "300.00", state: "entered", quote: null });
    expect(fact?.candidates.length).toBeGreaterThan(0);
    const event = rt.ctx.audit.list(rt.ctx.tenantId).at(-1);
    expect(event).toMatchObject({ action: "resale.value-entered", subject: { id: FILE } });
    expect(event?.after).toContain("300.00");
    expect(event?.after).toContain("Read the page myself");
  });

  it("refuses an empty note, a bad value, a path that is not a value and a missing package", async () => {
    const { rt } = await readDemo();
    const actor = rt.actAs("processor");
    const enter = (input: { path?: string; value?: string; note?: string; fileId?: string }) =>
      enterResaleValue(rt.ctx, actor, {
        fileId: FILE,
        path,
        value: "10.00",
        note: "why",
        ...input,
      });
    expect(enter({ note: "  " })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("note"),
    });
    expect(enter({ path: "cert.regular_assessment_amount", value: "ten" })).toMatchObject({
      ok: false,
    });
    expect(enter({ value: "" })).toMatchObject({ ok: false });
    expect(enter({ path: "cert.nothing" })).toMatchObject({ ok: false });
    expect(enter({ path: "fee.fee-99.amount" })).toMatchObject({ ok: false });
    expect(enter({ fileId: "file-48-oak" })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("no resale package"),
    });
    expect(resaleOf(rt.ctx, FILE)?.edits).toEqual({});
  });

  it("refuses a person who may not update requirements", async () => {
    const { rt } = await readDemo();
    const done = enterResaleValue(rt.ctx, rt.actAs("client"), {
      fileId: FILE,
      path,
      value: "1.00",
      note: "x",
    });
    expect(done).toMatchObject({ ok: false });
  });

  it("lets a person correct a value they entered before, and remembers the first one as was", async () => {
    const { rt } = await readDemo();
    const actor = rt.actAs("closer");
    enterResaleValue(rt.ctx, actor, { fileId: FILE, path, value: "1.00", note: "first" });
    enterResaleValue(rt.ctx, actor, { fileId: FILE, path, value: "2.00", note: "second" });
    expect(resaleOf(rt.ctx, FILE)?.edits[path]).toMatchObject({ value: "2.00", was: "1.00" });
  });
});
