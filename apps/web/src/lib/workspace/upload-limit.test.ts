import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT_MESSAGE, resetSpendLedger } from "../auth/spend-limit";
import { liveRuntime, makePdf, ScriptedTransport, TAX_BILL_LINES } from "./test-pdf";
import { uploadPdf } from "./upload";
import { LIVE_OFF_MESSAGE } from "./upload-rules";

// The daily limits on reading uploads with the paid AI service. No real model is called: the
// transport is a scripted stand-in that counts what it is asked.

const base = { fileId: "file-123-maple", kind: "tax-bill", fileName: "bill.pdf" };
const calls = (t: ScriptedTransport) => t.calls;

beforeEach(() => resetSpendLedger());
afterEach(() => {
  vi.unstubAllEnvs();
  resetSpendLedger();
});

describe("the daily limit on AI reads of uploads", () => {
  it("stops one person at their own limit, before any model call, and says why", async () => {
    vi.stubEnv("AI_UPLOADS_PER_USER_PER_DAY", "1");
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    const person = "pat@example.test";
    expect((await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes, person })).ok).toBe(true);
    const callsAfterFirst = calls(transport);
    const second = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes, person });
    expect(second).toEqual({ ok: false, message: DAILY_LIMIT_MESSAGE });
    expect(calls(transport)).toBe(callsAfterFirst);
    const other = await uploadPdf(rt, rt.actAs("closer"), {
      ...base,
      bytes,
      person: "cleo@example.test",
    });
    expect(other.ok).toBe(true);
  });

  it("stops everyone at the daily total, also when nobody signs in", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "1");
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES]);
    expect((await uploadPdf(rt, rt.actAs("closer"), { ...base, bytes })).ok).toBe(true);
    const callsAfterFirst = calls(transport);
    expect(await uploadPdf(rt, rt.actAs("closer"), { ...base, bytes })).toEqual({
      ok: false,
      message: DAILY_LIMIT_MESSAGE,
    });
    expect(await uploadPdf(rt, rt.actAs("closer"), { ...base, bytes, person: null })).toMatchObject(
      { ok: false },
    );
    expect(calls(transport)).toBe(callsAfterFirst);
  });

  it("checks before any scanned page is drawn or sent", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "0");
    const transport = new ScriptedTransport(undefined, { scan: () => ["A page"] });
    const rt = liveRuntime(transport);
    const bytes = await makePdf([TAX_BILL_LINES, null]);
    const result = await uploadPdf(rt, rt.actAs("closer"), { ...base, bytes });
    expect(result).toEqual({ ok: false, message: DAILY_LIMIT_MESSAGE });
    expect(calls(transport)).toBe(0);
    expect(
      rt.ctx.store.documents.list(rt.ctx.tenantId).some((d) => d.id.startsWith("doc-upload-")),
    ).toBe(false);
  });

  it("does not count a refusal that happens before the model would be reached", async () => {
    vi.stubEnv("AI_UPLOADS_PER_DAY", "1");
    const transport = new ScriptedTransport();
    const rt = liveRuntime(transport);
    const good = await makePdf([TAX_BILL_LINES]);
    const closer = rt.actAs("closer");
    const bad = new Uint8Array([1, 2, 3, 4, 5, 6]);
    expect((await uploadPdf(rt, closer, { ...base, bytes: bad })).ok).toBe(false); // not a PDF
    expect((await uploadPdf(rt, closer, { ...base, kind: "nope", bytes: good })).ok).toBe(false);
    expect((await uploadPdf(rt, closer, { ...base, bytes: new Uint8Array(0) })).ok).toBe(false);
    expect((await uploadPdf(rt, closer, { ...base, fileId: "nope", bytes: good })).ok).toBe(false);
    expect(
      (
        await uploadPdf(rt, rt.actAs("processor"), {
          ...base,
          bytes: new TextEncoder().encode("%PDF-1.7 broken"),
        })
      ).ok,
    ).toBe(false); // unreadable
    const live = { ...rt, mode: "recorded" as const };
    expect(await uploadPdf(live, closer, { ...base, bytes: good })).toEqual({
      ok: false,
      message: LIVE_OFF_MESSAGE,
    });
    expect(calls(transport)).toBe(0);
    expect((await uploadPdf(rt, closer, { ...base, bytes: good })).ok).toBe(true); // still the first
  });

  it("uses 20 per person and 100 in all when nothing is set", async () => {
    const rt = liveRuntime(new ScriptedTransport());
    const bytes = await makePdf([TAX_BILL_LINES]);
    const person = "pat@example.test";
    let accepted = 0;
    for (let i = 0; i < 22; i += 1) {
      const result = await uploadPdf(rt, rt.actAs("processor"), { ...base, bytes, person });
      if (result.message !== DAILY_LIMIT_MESSAGE) accepted += 1;
    }
    expect(accepted).toBe(20);
  });
});
