import { RecordedTransport } from "@clearfile/ai";
import { buildSampleFile } from "@clearfile/fixtures";
import {
  createDemoRuntime,
  createLiveRuntime,
  createLiveWorkspace,
  evaluateFileRelease,
  findSampleFile,
  isSampleFile,
  LIVE_TENANT_ID,
} from "@clearfile/workflows";
import { describe, expect, it, vi } from "vitest";
import { reserveAiUpload } from "../auth/spend-limit";
import { buildFileCard, listFileCards } from "./file-model";
import { buildQueueItems } from "./queue-model";
import { buildResaleModel } from "./resale-model";
import { removeSample, trySampleFile } from "./sample-file";
import { textPdf } from "./sample-pdf";

vi.mock("../auth/spend-limit", async (original) => {
  const real = await original<typeof import("../auth/spend-limit")>();
  return { ...real, reserveAiUpload: vi.fn(real.reserveAiUpload) };
});

const people = [
  { email: "pat@example.test", name: "Pat Processor", role: "processor" as const },
  { email: "cleo@example.test", name: "Cleo Closer", role: "closer" as const },
];

/** A saved office in live mode, with a model that would fail the test if it were ever asked. */
function liveOffice() {
  const ctx = createLiveWorkspace({ officeName: "Example Title Office", people });
  const rt = createLiveRuntime(ctx, { env: { MODELGATE_API_KEY: "placeholder-not-a-key" } });
  const asked = new RecordedTransport();
  return { rt: { ...rt, transport: asked, mode: "live" as const }, asked };
}

describe("trySampleFile", () => {
  it("opens the sample in the demo office, through real PDFs and recorded answers", async () => {
    const rt = createDemoRuntime({ env: {} });
    const made = await trySampleFile(rt, rt.actAs("processor"));
    expect(made).toMatchObject({
      ok: true,
      message: "Sample file (synthetic) is open. Everything in it is made up, and no AI was used.",
    });
    const fileId = made.fileId ?? "";
    expect(isSampleFile(rt.ctx, fileId)).toBe(true);
    const card = buildFileCard(rt.ctx, rt.ctx.store.files.get(rt.ctx.tenantId, fileId) as never);
    expect(card).toMatchObject({ address: "481 Juniper Row, Exampleton, TX 78999", sample: true });
    expect(listFileCards(rt.ctx).filter((c) => c.sample)).toHaveLength(1);
    // The demo's own files are not marked.
    expect(listFileCards(rt.ctx).filter((c) => c.sample !== true)).not.toHaveLength(0);
  });

  it("shows every flag the sample is for, in a live office, with no AI spend", async () => {
    const { rt, asked } = liveOffice();
    vi.mocked(reserveAiUpload).mockClear();
    const made = await trySampleFile(rt, rt.actAs("processor"));
    expect(made.ok).toBe(true);
    const fileId = made.fileId ?? "";
    // The office's own model was never asked, and nothing was counted against the daily limit.
    expect(asked.calls).toEqual([]);
    expect(reserveAiUpload).not.toHaveBeenCalled();

    const reasons = buildQueueItems(rt.ctx)
      .filter((item) => item.fileId === fileId)
      .map((item) => item.summary);
    expect(reasons.join("\n")).toContain("above the $198,400.00 estimate");
    expect(reasons.join("\n")).toContain("Wire instructions differ from the verified ones");
    expect(reasons.join("\n")).toMatch(/Overdue since .*: HOA payoff and status letter/);

    const gate = evaluateFileRelease(rt.ctx, fileId);
    expect(gate.ok && gate.value.open.map((o) => o.check.name)).toContain("instructions-unchanged");

    const model = buildResaleModel(rt.ctx, fileId, rt.actAs("processor"), "2026-12-20");
    const flags = model?.flags.map((flag) => flag.code) ?? [];
    expect(flags).toContain("total-due-over-one-period");
    expect(flags).toContain("payment-address-differs");
  });

  it("is the same file when pressed twice, and a client cannot press it", async () => {
    const { rt } = liveOffice();
    const first = await trySampleFile(rt, rt.actAs("processor"));
    const again = await trySampleFile(rt, rt.actAs("closer"));
    expect(again).toMatchObject({ ok: true, fileId: first.fileId });
    expect(again.message).toBe("Sample file (synthetic) is already here.");
    expect(rt.ctx.store.files.list(LIVE_TENANT_ID)).toHaveLength(1);
    const demo = createDemoRuntime({ env: {} });
    expect(await trySampleFile(demo, demo.users.client)).toEqual({
      ok: false,
      message: "A client cannot start a file.",
    });
  });

  it("gives a plain sentence, and keeps nothing, when something unexpected goes wrong", async () => {
    const rt = createDemoRuntime({ env: {} });
    const files = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const broken = { ...rt, ctx: { ...rt.ctx, deps: { ...rt.ctx.deps, now: () => "not a date" } } };
    const made = await trySampleFile(broken, rt.actAs("processor"));
    expect(made.ok).toBe(false);
    expect(made.message).not.toMatch(/Invalid|undefined|Error/);
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(files);
  });
});

describe("removeSample", () => {
  it("removes it in one call and says so", async () => {
    const { rt } = liveOffice();
    const made = await trySampleFile(rt, rt.actAs("processor"));
    const removed = removeSample(rt, rt.actAs("processor"), made.fileId ?? "");
    expect(removed).toEqual({ ok: true, message: "The sample file was removed." });
    expect(findSampleFile(rt.ctx)).toBeNull();
    expect(rt.ctx.store.files.list(LIVE_TENANT_ID)).toEqual([]);
    expect(removeSample(rt, rt.actAs("processor"), "file-nope")).toEqual({
      ok: false,
      message: "File not found",
    });
  });
});

describe("the sample PDFs", () => {
  it("are made the same way every time, are small, and print plain ASCII", async () => {
    const set = buildSampleFile("2026-12-20");
    let total = 0;
    for (const doc of [...set.documents.map((d) => d.pages), set.resale.package.pages]) {
      const first = await textPdf(doc);
      const second = await textPdf(doc);
      expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
      total += first.byteLength;
      expect(doc.flat().every((line) => /^[\x20-\x7e]*$/.test(line))).toBe(true);
    }
    expect(total).toBeLessThan(200_000);
    expect(buildSampleFile("2026-12-20")).toEqual(set);
  });

  it("invent every name: nothing real, only example.test mail and 555 numbers", () => {
    const text = [
      ...buildSampleFile("2026-12-20").documents.flatMap((d) => d.pages.flat()),
      ...buildSampleFile("2026-12-20").resale.package.pages.flat(),
    ].join("\n");
    for (const email of text.match(/[\w.+-]+@[\w.-]+/g) ?? []) {
      expect(email).toMatch(/@example\.(test|com)$/);
    }
    for (const phone of text.match(/\(?\d{3}\)?[ -]\d{3}-\d{4}/g) ?? []) {
      expect(phone).toMatch(/555/);
    }
  });
});
