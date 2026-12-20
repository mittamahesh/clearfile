import type { ExtractedValue as AiValue } from "@clearfile/ai";
import { verifyChain } from "@clearfile/core";
import { describe, expect, it } from "vitest";
import { deriveFingerprintKey } from "./account-fingerprint";
import { evaluateFileRelease, recordCallBack, verifyNewInstructions } from "./money";
import { enterFileDetails } from "./new-file";
import { enterPayoffAmount, enterPayoffLender, PAYOFF_ENTRY_REFUSAL } from "./payoff-details";
import {
  acceptReadInstructions,
  enterPaymentInstructions,
  readInstructionsOf,
} from "./payoff-instructions";
import { openQueue } from "./queue-sync";
import { createDemoRuntime } from "./runtime";
import type { DocumentReading } from "./state";

/** Made-up. The routing numbers pass the check digit; no account number here is real. */
const KEY = deriveFingerprintKey("synthetic-secret-for-fingerprints-0123456789");
const ROUTING = "135792461";
const OTHER_ROUTING = "021000021";
const LENDER = {
  name: "Harbor Example Servicing",
  phone: "555-010-0188",
  phoneSource: "The lender's website",
};
const WIRE = {
  beneficiary: "Harbor Example Servicing",
  bankName: "First Example Bank",
  routing: ROUTING,
  account: "000123454417",
  phone: "555-010-0999",
};

function typedFile() {
  const rt = createDemoRuntime({ env: {} });
  const cleo = rt.actAs("closer");
  const made = enterFileDetails(rt.ctx, cleo, {
    address: "9 Example Row",
    state: "TX",
    buyer: "Bea Example",
    seller: "Sam Example",
    price: "425000",
    closingDate: "2027-03-12",
  });
  if (!made.ok) throw new Error(made.reason);
  return { rt, cleo, pat: rt.actAs("processor"), max: rt.actAs("manager"), id: made.value.fileId };
}

const gateStatus = (rt: ReturnType<typeof createDemoRuntime>, id: string, check: string) => {
  const result = evaluateFileRelease(rt.ctx, id);
  if (!result.ok) throw new Error(result.reason);
  return result.value.decision.checks.find((c) => c.name === check)?.status;
};

function wireReading(id: string, over: Record<string, string | null> = {}): DocumentReading {
  const values: Record<string, string | null> = {
    beneficiary_name: "Harbor Example Servicing",
    bank_name: "First Example Bank",
    routing_number: ROUTING,
    account_last_four: "4417",
    ...over,
  };
  const fields: DocumentReading["fields"] = {};
  for (const [key, value] of Object.entries(values)) {
    const ai: AiValue = {
      field: key,
      value,
      quote: value === null ? null : `${key}: ${value}`,
      page: value === null ? null : 1,
      status: value === null ? "needs-human" : "accepted",
      candidates: [],
      reason: "",
    };
    fields[key] = {
      ai,
      value:
        value === null
          ? { value: null, quote: "", page: 1, status: "needs-human" }
          : { value, quote: `${key}: ${value}`, page: 1, status: "accepted" },
    };
  }
  return {
    documentId: `doc-wire-${id}`,
    fileId: id,
    aiKind: "wire-instructions",
    readAt: "2026-11-25T09:00:00.000Z",
    fields,
    reads: [],
  };
}

describe("enterPayoffLender", () => {
  it("adds the lender with the phone, who typed it and where it came from, and keeps the others", () => {
    const { rt, cleo, id } = typedFile();
    const done = enterPayoffLender(rt.ctx, cleo, id, LENDER);
    expect(done).toEqual({ ok: true, value: { name: LENDER.name } });
    const parties = rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties ?? [];
    expect(parties.map((p) => p.role)).toEqual(["buyer", "seller", "payoffLender"]);
    expect(parties[2]).toMatchObject({
      name: LENDER.name,
      phone: LENDER.phone,
      phoneEnteredBy: cleo.id,
      phoneSource: LENDER.phoneSource,
    });
    expect(Date.parse(parties[2]?.phoneEnteredAt ?? "")).not.toBeNaN();
    // The money screen reads this record for every file with a lender, so it is there, empty.
    expect(rt.ctx.ledger.instructions[id]).toMatchObject({ verified: null, requested: null });
  });

  it("changes the lender in place, with the old and new in the audit trail", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    const changed = enterPayoffLender(rt.ctx, max, id, {
      name: "Harbor Example Servicing LLC",
      phone: "555-010-0155",
      phoneSource: "A past verified call",
    });
    expect(changed.ok).toBe(true);
    const parties = rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties ?? [];
    expect(parties.filter((p) => p.role === "payoffLender")).toHaveLength(1);
    expect(parties.at(-1)).toMatchObject({ phone: "555-010-0155", phoneEnteredBy: max.id });
    const event = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "payoff.lender-entered");
    expect(event).toHaveLength(2);
    expect(event[0]).toMatchObject({ actorId: cleo.id, before: null });
    expect(event[0]?.after).toContain("entered by Cleo Closer");
    expect(event[1]?.before).toBe("Harbor Example Servicing, phone 555-010-0188");
    expect(event[1]?.after).toContain("555-010-0155");
    expect(event[1]?.after).toContain("entered by Max Manager");
  });

  it("is for a closer or a manager only, and says why", () => {
    const { rt, pat, id } = typedFile();
    const refused = enterPayoffLender(rt.ctx, pat, id, LENDER);
    expect(refused).toEqual({ ok: false, reason: PAYOFF_ENTRY_REFUSAL, problems: {} });
    const parties = rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties ?? [];
    expect(parties.some((p) => p.role === "payoffLender")).toBe(false);
    const client = rt.ctx.store.users.list(rt.ctx.tenantId).find((u) => u.role === "client");
    if (client === undefined) throw new Error("no client in the seed");
    expect(enterPayoffLender(rt.ctx, client, id, LENDER).ok).toBe(false);
    expect(
      rt.ctx.audit.list(rt.ctx.tenantId).some((e) => e.action === "payoff.lender-entered"),
    ).toBe(false);
  });

  it("names the box that is wrong and changes nothing", () => {
    const { rt, cleo, id } = typedFile();
    const bad = enterPayoffLender(rt.ctx, cleo, id, { ...LENDER, phone: "12", phoneSource: "" });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && Object.keys(bad.problems)).toEqual(["phone", "phoneSource"]);
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, id)?.parties).toHaveLength(2);
  });

  it("refuses a file that is not there", () => {
    const { rt, cleo } = typedFile();
    expect(enterPayoffLender(rt.ctx, cleo, "file-nope", LENDER)).toMatchObject({
      ok: false,
      reason: "File not found",
    });
  });

  it("puts the file on the money screen's list with the phone the gate counts for call-backs", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    // A call to the number on file, made after the instructions arrived by someone else, counts.
    recordCallBack(rt.ctx, max, id, "(555) 010-0188");
    expect(gateStatus(rt, id, "call-back-verified")).toBe("pass");
    const wrong = typedFile();
    enterPayoffLender(wrong.rt.ctx, wrong.cleo, wrong.id, LENDER);
    enterPaymentInstructions(wrong.rt.ctx, wrong.cleo, wrong.id, WIRE, KEY);
    // The phone printed on the instructions is not a phone on file.
    recordCallBack(wrong.rt.ctx, wrong.max, wrong.id, WIRE.phone);
    expect(gateStatus(wrong.rt, wrong.id, "call-back-verified")).toBe("fail");
  });
});

describe("enterPayoffAmount", () => {
  it("keeps whole cents, and says who entered it", () => {
    const { rt, cleo, id } = typedFile();
    expect(enterPayoffAmount(rt.ctx, cleo, id, "$184,206.07")).toEqual({
      ok: true,
      value: { cents: 18_420_607 },
    });
    const facts = rt.ctx.ledger.facts[id];
    expect(facts?.payoffEstimateCents).toBe(18_420_607);
    expect(facts?.payoffEnteredBy?.userId).toBe(cleo.id);
    const event = rt.ctx.audit.list(rt.ctx.tenantId).at(-1);
    expect(event).toMatchObject({
      action: "payoff.amount-entered",
      before: "unknown",
      after: "$184,206.07 (entered by Cleo Closer)",
    });
  });

  it("keeps an empty entry as unknown, never zero, and refuses zero", () => {
    const { rt, cleo, id } = typedFile();
    enterPayoffAmount(rt.ctx, cleo, id, "100.00");
    expect(enterPayoffAmount(rt.ctx, cleo, id, "")).toEqual({ ok: true, value: { cents: null } });
    expect(rt.ctx.ledger.facts[id]?.payoffEstimateCents).toBeNull();
    expect(rt.ctx.audit.list(rt.ctx.tenantId).at(-1)).toMatchObject({
      before: "$100.00",
      after: "unknown (entered by Cleo Closer)",
    });
    const zero = enterPayoffAmount(rt.ctx, cleo, id, "0");
    expect(!zero.ok && zero.problems.amount).toMatch(/cannot be zero/);
    expect(rt.ctx.ledger.facts[id]?.payoffEstimateCents).toBeNull();
  });

  it("is for a closer or a manager only, and needs a file with facts", () => {
    const { rt, pat, cleo, id } = typedFile();
    expect(enterPayoffAmount(rt.ctx, pat, id, "100.00")).toMatchObject({
      ok: false,
      reason: PAYOFF_ENTRY_REFUSAL,
    });
    expect(enterPayoffAmount(rt.ctx, cleo, "file-nope", "100.00")).toMatchObject({
      ok: false,
      reason: "File not found",
    });
    const noFacts = typedFile();
    delete noFacts.rt.ctx.ledger.facts[noFacts.id];
    expect(enterPayoffAmount(noFacts.rt.ctx, noFacts.cleo, noFacts.id, "100.00")).toMatchObject({
      ok: false,
      reason: "File not found",
    });
  });
});

describe("enterPaymentInstructions", () => {
  it("arrive pending: requested, never verified, with only the last four of the account", () => {
    const { rt, cleo, id } = typedFile();
    const done = enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    expect(done).toEqual({ ok: true, value: { outcome: "needs-verifying" } });
    const state = rt.ctx.ledger.instructions[id];
    expect(state).toMatchObject({
      verified: null,
      requested: {
        payeeName: "Harbor Example Servicing",
        routingNumber: ROUTING,
        accountNumber: "****4417",
      },
      changePending: true,
      details: {
        source: "typed",
        bankName: "First Example Bank",
        phoneOnInstructions: "555-010-0999",
        enteredBy: cleo.id,
        documentId: null,
      },
    });
    expect(state?.changedAt).not.toBeNull();
    expect(gateStatus(rt, id, "instructions-locked")).toBe("held");
    expect(gateStatus(rt, id, "instructions-unchanged")).toBe("held");
    expect(gateStatus(rt, id, "routing-number-valid")).toBe("pass");
  });

  it("never lets the whole account number reach the saved workspace, the audit trail or the queue", () => {
    const { rt, cleo, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    const everything = JSON.stringify({
      ledger: rt.ctx.ledger,
      audit: rt.ctx.audit.list(rt.ctx.tenantId),
      queue: rt.ctx.store.queueItems.list(rt.ctx.tenantId),
      files: rt.ctx.store.files.list(rt.ctx.tenantId),
    });
    expect(everything).not.toContain("000123454417");
    expect(everything).not.toContain("0123454417");
    const event = rt.ctx.audit.list(rt.ctx.tenantId).at(-1);
    expect(event).toMatchObject({ action: "payoff.instructions-entered", before: null });
    expect(event?.after).toBe(
      "Typed in: Harbor Example Servicing, routing ending 2461, account ending 4417; waiting for a phone check (by Cleo Closer)",
    );
  });

  it("verifies only after a call to a number on file, and then a changed account is held again", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    expect(verifyNewInstructions(rt.ctx, cleo, id).ok).toBe(false);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    const verified = verifyNewInstructions(rt.ctx, max, id);
    expect(verified.ok && verified.value.accountNumber).toBe("****4417");
    expect(gateStatus(rt, id, "instructions-locked")).toBe("pass");
    expect(gateStatus(rt, id, "instructions-unchanged")).toBe("pass");

    // The account changes: same path, so the gate's change logic engages and the old call is stale.
    const changed = enterPaymentInstructions(
      rt.ctx,
      cleo,
      id,
      {
        ...WIRE,
        account: "000999908888",
      },
      KEY,
    );
    expect(changed).toEqual({ ok: true, value: { outcome: "change-held" } });
    expect(rt.ctx.ledger.instructions[id]).toMatchObject({
      changePending: true,
      requested: { accountNumber: "****8888" },
      verified: { accountNumber: "****4417" },
    });
    expect(gateStatus(rt, id, "instructions-locked")).toBe("held");
    expect(gateStatus(rt, id, "instructions-unchanged")).toBe("held");
    expect(gateStatus(rt, id, "call-back-verified")).toBe("held");
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(false);
    expect(
      openQueue(rt.ctx).some(
        (i) => i.fileId === id && i.id.startsWith("queue:instructions-changed:"),
      ),
    ).toBe(true);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(true);
    expect(
      openQueue(rt.ctx).some(
        (i) => i.fileId === id && i.id.startsWith("queue:instructions-changed:"),
      ),
    ).toBe(false);
    // Each change is on the trail with its before and after, and the chain still links.
    const events = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .filter((e) => e.action === "payoff.instructions-entered");
    expect(events.at(-1)?.before).toContain("account ending 4417");
    expect(events.at(-1)?.after).toContain("account ending 8888");
    expect(events.at(-1)?.after).toContain("held until a phone check");
    expect(verifyChain(rt.ctx.audit.list(rt.ctx.tenantId)).ok).toBe(true);
  });

  it("raises one item for a change, not one for each edit while it is still pending", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    verifyNewInstructions(rt.ctx, max, id);
    enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, account: "000999908888" }, KEY);
    enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, account: "000999907777" }, KEY);
    const items = openQueue(rt.ctx).filter((i) => i.id.startsWith("queue:instructions-changed:"));
    expect(items).toHaveLength(1);
  });

  it("puts the verified instructions back when the same ones are entered again", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    verifyNewInstructions(rt.ctx, max, id);
    enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, routing: OTHER_ROUTING }, KEY);
    expect(gateStatus(rt, id, "instructions-locked")).toBe("held");
    const back = enterPaymentInstructions(
      rt.ctx,
      cleo,
      id,
      {
        ...WIRE,
        beneficiary: " harbor example SERVICING ",
      },
      KEY,
    );
    expect(back).toEqual({ ok: true, value: { outcome: "matches-verified" } });
    expect(rt.ctx.ledger.instructions[id]).toMatchObject({ changePending: false, changedAt: null });
    expect(gateStatus(rt, id, "instructions-locked")).toBe("pass");
    expect(gateStatus(rt, id, "instructions-unchanged")).toBe("pass");
    expect(
      openQueue(rt.ctx).some(
        (i) => i.fileId === id && i.id.startsWith("queue:instructions-changed:"),
      ),
    ).toBe(false);
  });

  it("refuses a bad routing number without saving anything, and a processor", () => {
    const { rt, cleo, pat, id } = typedFile();
    const bad = enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, routing: "123456789" }, KEY);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.problems.routing).toMatch(/check digit/);
    expect(rt.ctx.ledger.instructions[id]).toBeUndefined();
    expect(enterPaymentInstructions(rt.ctx, pat, id, WIRE, KEY)).toMatchObject({
      ok: false,
      reason: PAYOFF_ENTRY_REFUSAL,
    });
    expect(rt.ctx.ledger.instructions[id]).toBeUndefined();
  });
});

describe("acceptReadInstructions", () => {
  it("makes what the AI read the requested instructions, pending, with the person who accepted them", () => {
    const { rt, cleo, id } = typedFile();
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id);
    expect(readInstructionsOf(rt.ctx, id)).toMatchObject({
      documentId: `doc-wire-${id}`,
      bankName: "First Example Bank",
      instructions: { accountNumber: "****4417" },
    });
    expect(acceptReadInstructions(rt.ctx, cleo, id)).toEqual({
      ok: true,
      value: { outcome: "needs-verifying" },
    });
    expect(rt.ctx.ledger.instructions[id]).toMatchObject({
      verified: null,
      changePending: true,
      requested: { payeeName: "Harbor Example Servicing", accountNumber: "****4417" },
      details: { source: "wire-document", documentId: `doc-wire-${id}`, enteredBy: cleo.id },
    });
    expect(rt.ctx.audit.list(rt.ctx.tenantId).at(-1)).toMatchObject({
      action: "payoff.instructions-accepted",
      after:
        "Read from the wire document and accepted: Harbor Example Servicing, routing ending 2461, account ending 4417; waiting for a phone check (by Cleo Closer)",
    });
  });

  it("will not accept a reading with a missing or doubtful part, or when nothing was read", () => {
    const { rt, cleo, pat, id } = typedFile();
    expect(acceptReadInstructions(rt.ctx, cleo, id)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("Type them in instead"),
    });
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id, { account_last_four: null });
    expect(readInstructionsOf(rt.ctx, id)).toBeNull();
    expect(acceptReadInstructions(rt.ctx, cleo, id).ok).toBe(false);
    expect(acceptReadInstructions(rt.ctx, pat, id)).toMatchObject({
      ok: false,
      reason: PAYOFF_ENTRY_REFUSAL,
    });
    expect(rt.ctx.ledger.instructions[id]).toBeUndefined();
  });

  it("treats a read change after verification like any other change", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    verifyNewInstructions(rt.ctx, max, id);
    rt.ctx.ledger.readings[`doc-wire-${id}`] = wireReading(id, { account_last_four: "6060" });
    expect(acceptReadInstructions(rt.ctx, cleo, id)).toEqual({
      ok: true,
      value: { outcome: "change-held" },
    });
    expect(gateStatus(rt, id, "instructions-locked")).toBe("held");
    expect(gateStatus(rt, id, "call-back-verified")).toBe("held");
  });
});

describe("who may make the call-back", () => {
  const CHANGED = { ...WIRE, account: "000999908888" };
  const setup = () => {
    const f = typedFile();
    enterPayoffLender(f.rt.ctx, f.cleo, f.id, LENDER);
    enterPaymentInstructions(f.rt.ctx, f.cleo, f.id, WIRE, KEY);
    return f;
  };
  const SAME_PERSON =
    "You entered the phone number on file or the payment instructions, so another person has to make the call-back";

  it("refuses a call from the person who entered the phone number and the instructions", () => {
    const { rt, cleo, max, id } = setup();
    expect(recordCallBack(rt.ctx, cleo, id, LENDER.phone)).toEqual({
      ok: false,
      reason: SAME_PERSON,
    });
    expect(rt.ctx.ledger.instructions[id]?.callBack).toBeNull();
    expect(verifyNewInstructions(rt.ctx, cleo, id).ok).toBe(false);
    // Another person's call counts and verifies.
    expect(recordCallBack(rt.ctx, max, id, LENDER.phone).ok).toBe(true);
    expect(gateStatus(rt, id, "call-back-verified")).toBe("pass");
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(true);
  });

  it("refuses a call from the person who entered only the instructions, or only the number", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, LENDER);
    enterPaymentInstructions(rt.ctx, max, id, WIRE, KEY);
    // Cleo entered the number, Max entered the instructions: neither may call.
    expect(recordCallBack(rt.ctx, cleo, id, LENDER.phone)).toEqual({
      ok: false,
      reason: SAME_PERSON,
    });
    expect(recordCallBack(rt.ctx, max, id, LENDER.phone)).toEqual({
      ok: false,
      reason: SAME_PERSON,
    });
  });

  it("holds a changed account to the same rule: the person who entered the change cannot vouch for it", () => {
    const { rt, cleo, max, id } = setup();
    recordCallBack(rt.ctx, max, id, LENDER.phone);
    verifyNewInstructions(rt.ctx, max, id);
    // Max types the new account. Max entered it, so Max cannot call about it, and the gate says so.
    enterPaymentInstructions(rt.ctx, max, id, CHANGED, KEY);
    expect(recordCallBack(rt.ctx, max, id, LENDER.phone)).toEqual({
      ok: false,
      reason: SAME_PERSON,
    });
    // The old call by Max was before the change, and is still on record: the gate fails it too.
    expect(gateStatus(rt, id, "call-back-verified")).toBe("fail");
    expect(verifyNewInstructions(rt.ctx, max, id).ok).toBe(false);
    // Cleo entered the lender's number, so Cleo cannot call either: nobody else is left to do it.
    expect(recordCallBack(rt.ctx, cleo, id, LENDER.phone)).toEqual({
      ok: false,
      reason: SAME_PERSON,
    });
  });

  it("stays closed when a number entered in the app has no recorded entrant", () => {
    const { rt, max, id } = setup();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (!file) throw new Error("file");
    rt.ctx.store.files.put(rt.ctx.tenantId, {
      ...file,
      parties: file.parties.map((p) => ({ ...p, phoneEnteredBy: undefined })),
    });
    const result = recordCallBack(rt.ctx, max, id, LENDER.phone);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toMatch(/Nobody is recorded as having entered/);
  });

  it("does not apply to a number that was never typed in here (seeded or demo parties)", () => {
    const { rt, max, id } = setup();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (!file) throw new Error("file");
    rt.ctx.store.files.put(rt.ctx.tenantId, {
      ...file,
      parties: file.parties.map((p) => ({
        ...p,
        phoneEnteredBy: undefined,
        phoneEnteredAt: undefined,
        phoneSource: undefined,
      })),
    });
    // The instructions were typed by Cleo, so Cleo still cannot call; Max can.
    expect(recordCallBack(rt.ctx, max, id, LENDER.phone).ok).toBe(true);
    const state = rt.ctx.ledger.instructions[id];
    if (!state) throw new Error("state");
    state.details = null;
    expect(recordCallBack(rt.ctx, rt.actAs("closer"), id, LENDER.phone).ok).toBe(true);
  });
});
