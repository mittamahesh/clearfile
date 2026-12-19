// The payoff forms in a live workspace: each saves as the signed-in person, only a closer or a
// manager may use them, and what was typed (an account number above all) never comes back out in
// an answer, the saved office or its audit trail. Runs the real actions on pglite.

import { CONFLICT_MESSAGE } from "@clearfile/db";
import { livePersonId } from "@clearfile/workflows";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => void jar.set(name, value),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@clearfile/db", async (original) =>
  (await import("../../../../lib/test-support/live-db")).withPglite(await original()),
);

import { SESSION_COOKIE, signSession, startSession } from "../../../../lib/auth/session";
import { parseUsers } from "../../../../lib/auth/users";
import { resetLive } from "../../../../lib/live-workspace";
import { getWorkspace, resetRuntime } from "../../../../lib/runtime";
import { TEST_SECRET, TEST_USERS } from "../../../../lib/test-support/auth-fixtures";
import { freshDatabase, liveEnv, testDb } from "../../../../lib/test-support/live-db";
import { openExampleFile } from "../../../../lib/test-support/live-seed";
import { withWorkspace } from "../../../../lib/with-workspace";
import {
  acceptReadInstructionsAction,
  savePaymentInstructionsAction,
  savePayoffAmountAction,
  savePayoffLenderAction,
} from "./payoff-actions";

const people = parseUsers(JSON.stringify(TEST_USERS));
const [pat, cleo, max] = people;
if (pat === undefined || cleo === undefined || max === undefined) throw new Error("fixture");
const signInAs = (person: typeof cleo) =>
  void jar.set(SESSION_COOKIE, signSession(startSession(person, Date.now()), TEST_SECRET));
const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const restart = async () => {
  resetRuntime();
  await resetLive();
};

/** Made-up. The routing number passes its check digit. */
const ACCOUNT = "000123454417";
const LENDER = {
  fileId: "file-1",
  name: "Harbor Example Servicing",
  phone: "555-010-0188",
  phoneSource: "The lender's website",
};
const WIRE = {
  fileId: "file-1",
  beneficiary: "Harbor Example Servicing",
  bankName: "First Example Bank",
  routing: "135792461",
  account: ACCOUNT,
  phone: "",
};
const everything = async () => {
  const { ctx } = await getWorkspace();
  return JSON.stringify({
    ledger: ctx.ledger,
    audit: ctx.store.audit.list("office"),
    files: ctx.store.files.list("office"),
  });
};

beforeEach(async () => {
  jar.clear();
  for (const [name, value] of Object.entries(liveEnv())) vi.stubEnv(name, value);
  signInAs(cleo);
  await withWorkspace((rt) => openExampleFile(rt.ctx, "file-1", "1 Example Lane"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await restart();
  await freshDatabase();
});

describe("the payoff forms in a live workspace", () => {
  it("save as the signed-in person and are still there after a restart", async () => {
    expect(await savePayoffLenderAction(null, form(LENDER))).toMatchObject({ ok: true });
    expect(
      await savePayoffAmountAction(null, form({ fileId: "file-1", amount: "184206.07" })),
    ).toMatchObject({ ok: true, message: "Saved. The payoff amount is $184,206.07." });
    expect(await savePaymentInstructionsAction(null, form(WIRE))).toMatchObject({
      ok: true,
      message: expect.stringContaining("not verified yet"),
    });
    await restart();
    const { ctx } = await getWorkspace();
    const lender = ctx.store.files
      .get("office", "file-1")
      ?.parties.find((p) => p.role === "payoffLender");
    expect(lender).toMatchObject({
      phone: "555-010-0188",
      phoneEnteredBy: livePersonId(cleo.email),
    });
    expect(ctx.ledger.facts["file-1"]?.payoffEstimateCents).toBe(18_420_607);
    expect(ctx.ledger.instructions["file-1"]).toMatchObject({
      verified: null,
      changePending: true,
      requested: { accountNumber: "****4417", routingNumber: "135792461" },
      details: { source: "typed", enteredBy: livePersonId(cleo.email) },
    });
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("never keep, log or answer with the whole account number", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const good = await savePaymentInstructionsAction(null, form(WIRE));
    const bad = await savePaymentInstructionsAction(
      null,
      form({ ...WIRE, routing: "123456789", account: "12ab" }),
    );
    expect(JSON.stringify([good, bad])).not.toContain(ACCOUNT);
    expect(JSON.stringify(bad)).not.toContain("123456789");
    expect(await everything()).not.toContain("0123454417");
    await restart();
    expect(await everything()).not.toContain("0123454417");
    for (const spy of [log, err])
      expect(JSON.stringify(spy.mock.calls)).not.toContain("0123454417");
    log.mockRestore();
    err.mockRestore();
  });

  it("keep a fingerprint of the whole account next to the last four, never the number", async () => {
    await savePaymentInstructionsAction(null, form(WIRE));
    await restart();
    const { ctx } = await getWorkspace();
    const requested = ctx.ledger.instructions["file-1"]?.requested;
    expect(requested?.accountNumber).toBe("****4417");
    expect(requested?.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(await everything()).not.toContain("0123454417");
    expect(JSON.stringify(ctx.store.audit.list("office"))).not.toContain(requested?.fingerprint);
  });

  it("hold a different account that ends in the same four digits, as a change", async () => {
    await savePayoffLenderAction(null, form(LENDER));
    await savePaymentInstructionsAction(null, form(WIRE));
    await withWorkspace((rt) => {
      const state = rt.ctx.ledger.instructions["file-1"];
      if (state?.requested == null) throw new Error("fixture");
      state.verified = { ...state.requested, verifiedAt: "2026-12-01T09:00:00.000Z" };
      state.changePending = false;
      state.changedAt = null;
    });
    const same = await savePaymentInstructionsAction(null, form(WIRE));
    expect(same).toMatchObject({
      ok: true,
      message: expect.stringContaining("same as the verified"),
    });
    const swapped = await savePaymentInstructionsAction(
      null,
      form({ ...WIRE, account: "000999904417" }),
    );
    expect(swapped).toMatchObject({
      ok: true,
      message: expect.stringContaining("Saved as a change"),
    });
    await restart();
    const state = (await getWorkspace()).ctx.ledger.instructions["file-1"];
    expect(state?.changePending).toBe(true);
    expect(state?.requested?.accountNumber).toBe(state?.verified?.accountNumber);
  });

  it("refuse a processor on every form, and save nothing", async () => {
    signInAs(pat);
    const before = (await getWorkspace()).ctx.store.audit.list("office").length;
    const answers = [
      await savePayoffLenderAction(null, form(LENDER)),
      await savePayoffAmountAction(null, form({ fileId: "file-1", amount: "100.00" })),
      await savePaymentInstructionsAction(null, form(WIRE)),
      await acceptReadInstructionsAction(null, form({ fileId: "file-1" })),
    ];
    for (const answer of answers) {
      expect(answer).toEqual({
        ok: false,
        message: "Only a closer or a manager can enter payoff details.",
        problems: {},
      });
    }
    await restart();
    const { ctx } = await getWorkspace();
    expect(ctx.store.audit.list("office")).toHaveLength(before);
    expect(ctx.ledger.instructions["file-1"]).toBeUndefined();
    expect(ctx.store.files.get("office", "file-1")?.parties).toHaveLength(2);
  });

  it("let a manager enter details too", async () => {
    signInAs(max);
    expect(await savePayoffLenderAction(null, form(LENDER))).toMatchObject({ ok: true });
  });

  it("say which box is wrong, in words, and save nothing", async () => {
    const answer = await savePayoffLenderAction(null, form({ ...LENDER, phone: "12" }));
    expect(answer).toMatchObject({ ok: false, message: "Check the details marked below." });
    expect(answer?.problems.phone).toMatch(/10 to 15 digits/);
    const refusedFile = await savePayoffAmountAction(
      null,
      form({ fileId: "nope", amount: "100.00" }),
    );
    expect(refusedFile).toMatchObject({ ok: false, message: "File not found" });
    expect(await acceptReadInstructionsAction(null, form({ fileId: "file-1" }))).toMatchObject({
      ok: false,
      message: expect.stringContaining("Type them in instead"),
    });
    await restart();
    expect((await getWorkspace()).ctx.ledger.instructions["file-1"]).toBeUndefined();
  });

  it("answer a lost race with the plain sentence and keep none of the change", async () => {
    testDb.beforeSave = async () => {
      await withWorkspace((rt) => openExampleFile(rt.ctx, "file-2", "2 Example Lane"));
    };
    expect(await savePayoffLenderAction(null, form(LENDER))).toEqual({
      ok: false,
      message: CONFLICT_MESSAGE,
      problems: {},
    });
    await restart();
    const { ctx } = await getWorkspace();
    expect(ctx.store.files.get("office", "file-1")?.parties).toHaveLength(2);
  });

  it("are not available in a demo workspace", async () => {
    vi.stubEnv("WORKSPACE_MODE", "demo");
    expect(await savePayoffLenderAction(null, form(LENDER))).toEqual({
      ok: false,
      message: "Payoff details are entered in a live workspace.",
      problems: {},
    });
  });
});
