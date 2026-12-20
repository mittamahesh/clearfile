import { describe, expect, it } from "vitest";
import {
  accountFingerprint,
  deriveFingerprintKey,
  partialInstructionsProblem,
} from "./account-fingerprint";
import { evaluateFileRelease, recordCallBack, verifyNewInstructions } from "./money";
import { enterFileDetails } from "./new-file";
import { enterPayoffLender } from "./payoff-details";
import { acceptReadInstructions, enterPaymentInstructions } from "./payoff-instructions";
import { afterReading } from "./process-document";
import { createDemoRuntime } from "./runtime";
import type { DocumentReading } from "./state";

const KEY = deriveFingerprintKey("synthetic-secret-for-fingerprints-0123456789");
/** Made-up. Two different accounts that share their last four digits, and one routing number. */
const WIRE = {
  beneficiary: "Harbor Example Servicing",
  bankName: "First Example Bank",
  routing: "135792461",
  account: "000123454417",
  phone: "",
};
const SWAP = { ...WIRE, account: "000999904417" };
const LENDER = {
  name: "Harbor Example",
  phone: "555-010-0188",
  phoneSource: "The lender's website",
};

function verifiedFile() {
  const rt = createDemoRuntime({ env: {} });
  const cleo = rt.actAs("closer");
  const max = rt.actAs("manager");
  const made = enterFileDetails(rt.ctx, cleo, {
    address: "9 Example Row",
    state: "TX",
    buyer: "Bea Example",
    seller: "Sam Example",
    price: "",
    closingDate: "2027-03-12",
  });
  if (!made.ok) throw new Error(made.reason);
  const id = made.value.fileId;
  enterPayoffLender(rt.ctx, cleo, id, LENDER);
  enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
  recordCallBack(rt.ctx, max, id, LENDER.phone);
  if (!verifyNewInstructions(rt.ctx, max, id).ok) throw new Error("not verified");
  return { rt, cleo, max, id };
}

const status = (rt: ReturnType<typeof createDemoRuntime>, id: string, check: string) => {
  const result = evaluateFileRelease(rt.ctx, id);
  if (!result.ok) throw new Error(result.reason);
  return result.value.decision.checks.find((c) => c.name === check)?.status;
};

describe("typed instructions carry a fingerprint of the whole account", () => {
  it("keeps it on the requested instructions and on the verified ones, never the number", () => {
    const { rt, id } = verifiedFile();
    const state = rt.ctx.ledger.instructions[id];
    const expected = accountFingerprint(KEY, WIRE.routing, WIRE.account);
    expect(state?.requested).toMatchObject({ accountNumber: "****4417", fingerprint: expected });
    expect(state?.verified).toMatchObject({ accountNumber: "****4417", fingerprint: expected });
    expect(JSON.stringify([rt.ctx.ledger, rt.ctx.audit.list(rt.ctx.tenantId)])).not.toContain(
      "0123454417",
    );
    expect(JSON.stringify(rt.ctx.audit.list(rt.ctx.tenantId))).not.toContain(expected);
  });

  it("fails closed when the server has no key, and saves nothing", () => {
    const rt = createDemoRuntime({ env: {} });
    const cleo = rt.actAs("closer");
    const result = enterPaymentInstructions(rt.ctx, cleo, "file-123-maple", WIRE, null);
    expect(result).toEqual({
      ok: false,
      reason:
        "Payment instructions cannot be entered because this server has no secret to protect account numbers with.",
      problems: {},
    });
    expect(rt.ctx.ledger.instructions["file-123-maple"]?.details).toBeUndefined();
  });
});

describe("a different account with the same last four digits", () => {
  it("is a change: held until a new call, even though every visible value matches", () => {
    const { rt, cleo, max, id } = verifiedFile();
    expect(status(rt, id, "instructions-unchanged")).toBe("pass");
    const swapped = enterPaymentInstructions(rt.ctx, cleo, id, SWAP, KEY);
    expect(swapped).toEqual({ ok: true, value: { outcome: "change-held" } });
    const state = rt.ctx.ledger.instructions[id];
    expect(state?.changePending).toBe(true);
    expect(state?.requested?.accountNumber).toBe(state?.verified?.accountNumber);
    expect(status(rt, id, "instructions-unchanged")).toBe("held");
    expect(status(rt, id, "call-back-verified")).toBe("held");
    // The call made before the swap cannot verify it. A new one can.
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(false);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(true);
    expect(rt.ctx.ledger.instructions[id]?.verified).toMatchObject({
      fingerprint: accountFingerprint(KEY, SWAP.routing, SWAP.account),
    });
    expect(status(rt, id, "instructions-unchanged")).toBe("pass");
  });

  it("is told apart from the same account typed again, which changes nothing", () => {
    const { rt, cleo, id } = verifiedFile();
    const again = enterPaymentInstructions(
      rt.ctx,
      cleo,
      id,
      { ...WIRE, account: "0001 2345 4417" },
      KEY,
    );
    expect(again).toEqual({ ok: true, value: { outcome: "matches-verified" } });
    expect(rt.ctx.ledger.instructions[id]?.changePending).toBe(false);
    expect(status(rt, id, "instructions-unchanged")).toBe("pass");
  });

  it("is held when the same account comes in under a different routing number too", () => {
    const { rt, cleo, id } = verifiedFile();
    const moved = enterPaymentInstructions(
      rt.ctx,
      cleo,
      id,
      { ...WIRE, routing: "021000021" },
      KEY,
    );
    expect(moved).toEqual({ ok: true, value: { outcome: "change-held" } });
  });

  it("falls back to the last four for verified instructions that have no fingerprint (older or demo data)", () => {
    const { rt, cleo, id } = verifiedFile();
    const state = rt.ctx.ledger.instructions[id];
    if (state?.verified == null) throw new Error("not verified");
    delete state.verified.fingerprint;
    const same = enterPaymentInstructions(rt.ctx, cleo, id, SWAP, KEY);
    expect(same).toEqual({ ok: true, value: { outcome: "matches-verified" } });
    const other = enterPaymentInstructions(
      rt.ctx,
      cleo,
      id,
      { ...WIRE, account: "000123458888" },
      KEY,
    );
    expect(other).toEqual({ ok: true, value: { outcome: "change-held" } });
  });
});

function wireReading(id: string, last4 = "4417"): DocumentReading {
  const field = (key: string, value: string) => ({
    ai: {
      field: key,
      value,
      quote: `${key}: ${value}`,
      page: 1,
      status: "accepted" as const,
      candidates: [],
      reason: "",
    },
    value: { value, quote: `${key}: ${value}`, page: 1, status: "accepted" as const },
  });
  return {
    documentId: `doc-wire-${id}`,
    fileId: id,
    aiKind: "wire-instructions",
    readAt: "2026-11-25T09:00:00.000Z",
    reads: [],
    fields: {
      beneficiary_name: field("beneficiary_name", "Harbor Example Servicing"),
      routing_number: field("routing_number", "135792461"),
      account_last_four: field("account_last_four", last4),
    },
  };
}

describe("a wire document only gives the last four digits", () => {
  it("is partial: held as a change, and flagged until a person types the full number", () => {
    const { rt, id } = verifiedFile();
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id);
    rt.ctx.ledger.docMeta[`doc-wire-${id}`] = {
      receivedAt: "2026-12-18T09:00:00.000Z",
      emailId: null,
    };
    afterReading(rt.ctx, `doc-wire-${id}`);
    const state = rt.ctx.ledger.instructions[id];
    expect(state?.changePending).toBe(true);
    expect(state?.requested?.fingerprint).toBeUndefined();
    expect(status(rt, id, "instructions-unchanged")).toBe("held");
    expect(partialInstructionsProblem(state)).toBe(
      "Only the last four digits of the account are known from the document. Type the full account number to verify it.",
    );
  });

  it("moves the change to now, so a call made before the document came in cannot verify it", () => {
    const { rt, max, id } = verifiedFile();
    const before = rt.ctx.ledger.instructions[id]?.changedAt;
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id);
    afterReading(rt.ctx, `doc-wire-${id}`);
    const after = rt.ctx.ledger.instructions[id]?.changedAt;
    expect(after).not.toBe(before);
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(false);
    // Reading the same document again does not move it.
    afterReading(rt.ctx, `doc-wire-${id}`);
    expect(rt.ctx.ledger.instructions[id]?.changedAt).toBe(after);
  });

  it("is cleared by typing the full number: matching the verified account, or a new one to verify", () => {
    const { rt, cleo, id } = verifiedFile();
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id);
    expect(acceptReadInstructions(rt.ctx, cleo, id)).toEqual({
      ok: true,
      value: { outcome: "change-held" },
    });
    expect(partialInstructionsProblem(rt.ctx.ledger.instructions[id])).not.toBeNull();
    expect(enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY)).toEqual({
      ok: true,
      value: { outcome: "matches-verified" },
    });
    expect(partialInstructionsProblem(rt.ctx.ledger.instructions[id])).toBeNull();
  });

  it("cannot be verified, even after a good call, until the full number is typed", () => {
    const { rt, cleo, max, id } = verifiedFile();
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id);
    afterReading(rt.ctx, `doc-wire-${id}`);
    acceptReadInstructions(rt.ctx, cleo, id);
    // A call after the change, to the number on file, by someone who did not enter anything.
    expect(recordCallBack(rt.ctx, max, id, LENDER.phone).ok).toBe(true);
    expect(status(rt, id, "call-back-verified")).toBe("pass");
    const before = rt.ctx.ledger.instructions[id]?.verified;
    expect(verifyNewInstructions(rt.ctx, max, id)).toEqual({
      ok: false,
      reason:
        "Only the last four digits of the account are known from the document. Type the full account number to verify it.",
    });
    // Nothing changed: the verified account is still the old one, and the change is still held.
    expect(rt.ctx.ledger.instructions[id]?.verified).toBe(before);
    expect(rt.ctx.ledger.instructions[id]?.changePending).toBe(true);
    expect(status(rt, id, "instructions-unchanged")).toBe("held");
    // Typing the full number (the same account) clears it, and then nothing is left to verify.
    enterPaymentInstructions(rt.ctx, cleo, id, SWAP, KEY);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(true);
  });

  it("is not partial when nothing with a fingerprint was ever verified (first time, older, demo)", () => {
    const rt = createDemoRuntime({ env: {} });
    expect(partialInstructionsProblem(rt.ctx.ledger.instructions["file-123-maple"])).toBeNull();
    expect(partialInstructionsProblem(undefined)).toBeNull();
  });
});
