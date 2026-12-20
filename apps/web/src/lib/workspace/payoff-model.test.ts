import type { ExtractedValue as AiValue } from "@clearfile/ai";
import {
  acceptReadInstructions,
  createDemoRuntime,
  type DemoRuntime,
  deriveFingerprintKey,
  enterFileDetails,
  enterPaymentInstructions,
  enterPayoffAmount,
  enterPayoffLender,
  recordCallBack,
  verifyNewInstructions,
} from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { buildPayoffSection } from "./payoff-model";

const KEY = deriveFingerprintKey("synthetic-secret-for-fingerprints-0123456789");
const WIRE = {
  beneficiary: "Harbor Example Servicing",
  bankName: "First Example Bank",
  routing: "135792461",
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
    price: "",
    closingDate: "2027-03-12",
  });
  if (!made.ok) throw new Error(made.reason);
  return {
    rt,
    cleo,
    max: rt.actAs("manager"),
    pat: rt.actAs("processor"),
    id: made.value.fileId,
  };
}

function wireReading(
  rt: DemoRuntime,
  id: string,
  routing = "135792461",
  last4: string | null = "4417",
) {
  const field = (key: string, value: string | null) => {
    const ai: AiValue = {
      field: key,
      value,
      quote: value === null ? null : `${key}: ${value}`,
      page: value === null ? null : 2,
      status: value === null ? "needs-human" : "accepted",
      candidates: [],
      reason: "",
    };
    return [
      key,
      {
        ai,
        value:
          value === null
            ? { value: null, quote: "", page: 1, status: "needs-human" as const }
            : { value, quote: `${key}: ${value}`, page: 2, status: "accepted" as const },
      },
    ] as const;
  };
  rt.ctx.ledger.readings["doc-wire"] = {
    documentId: "doc-wire",
    fileId: id,
    aiKind: "wire-instructions",
    readAt: "2026-11-25T09:00:00.000Z",
    reads: [],
    fields: Object.fromEntries([
      field("beneficiary_name", "Harbor Example Servicing"),
      field("bank_name", null),
      field("routing_number", routing),
      field("account_last_four", last4),
    ]),
  };
}

describe("buildPayoffSection", () => {
  it("is empty for a file with nothing entered: unknown payoff, no lender, no instructions", () => {
    const { rt, cleo, id } = typedFile();
    const model = buildPayoffSection(rt.ctx, id, cleo);
    expect(model).toMatchObject({
      fileId: id,
      slug: "9-example-row",
      mayEnter: true,
      lender: null,
      amount: { display: "unknown", entry: null },
      instructions: null,
      read: null,
      defaults: { lenderName: "", lenderPhone: "", amount: "", beneficiary: "", bankName: "" },
    });
    expect(buildPayoffSection(rt.ctx, "nope", cleo)).toBeNull();
  });

  it("says who may enter, by the real permission check", () => {
    const { rt, pat, id } = typedFile();
    expect(buildPayoffSection(rt.ctx, id, pat)?.mayEnter).toBe(false);
    expect(buildPayoffSection(rt.ctx, id, rt.actAs("manager"))?.mayEnter).toBe(true);
  });

  it("shows the lender with who entered the number, when and from where", () => {
    const { rt, cleo, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, {
      name: "Harbor Example Servicing",
      phone: "555-010-0188",
      phoneSource: "The lender's website",
    });
    const model = buildPayoffSection(rt.ctx, id, cleo);
    expect(model?.lender).toEqual({
      name: "Harbor Example Servicing",
      phone: "555-010-0188",
      entry: expect.stringMatching(
        /^Entered by Cleo Closer on \w{3} \d+, \d{4}\. Source: The lender's website\.$/,
      ),
    });
    expect(model?.defaults).toMatchObject({
      lenderName: "Harbor Example Servicing",
      lenderPhone: "555-010-0188",
    });
  });

  it("is honest about a number nobody recorded, or no number at all", () => {
    const { rt, id } = typedFile();
    const file = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (file === undefined) throw new Error("no file");
    const put = (party: { role: "payoffLender"; name: string; phone?: string }) =>
      rt.ctx.store.files.put(rt.ctx.tenantId, { ...file, parties: [party] });
    put({ role: "payoffLender", name: "Old Servicing", phone: "555-010-0142" });
    expect(buildPayoffSection(rt.ctx, id, rt.actAs("closer"))?.lender?.entry).toBe(
      "Nobody has recorded who entered this number.",
    );
    put({ role: "payoffLender", name: "Old Servicing" });
    expect(buildPayoffSection(rt.ctx, id, rt.actAs("closer"))?.lender).toEqual({
      name: "Old Servicing",
      phone: null,
      entry: "No phone number is on file yet.",
    });
    put({ role: "payoffLender", name: "No Source", phone: "555-010-0142" });
    const file2 = rt.ctx.store.files.get(rt.ctx.tenantId, id);
    if (file2 === undefined) throw new Error("no file");
    rt.ctx.store.files.put(rt.ctx.tenantId, {
      ...file2,
      parties: [
        {
          role: "payoffLender",
          name: "No Source",
          phone: "555-010-0142",
          phoneEnteredBy: rt.actAs("manager").id,
          phoneEnteredAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    });
    expect(buildPayoffSection(rt.ctx, id, rt.actAs("closer"))?.lender?.entry).toBe(
      "Entered by Max Manager on Dec 1, 2026.",
    );
  });

  it("shows a typed amount in dollars and cents, and puts the same figure back in the box", () => {
    const { rt, cleo, id } = typedFile();
    enterPayoffAmount(rt.ctx, cleo, id, "184206.07");
    const model = buildPayoffSection(rt.ctx, id, cleo);
    expect(model?.amount.display).toBe("$184,206.07");
    expect(model?.amount.entry).toMatch(/^Entered by Cleo Closer on /);
    expect(model?.defaults.amount).toBe("184206.07");
    enterPayoffAmount(rt.ctx, cleo, id, "100.05");
    expect(buildPayoffSection(rt.ctx, id, cleo)?.defaults.amount).toBe("100.05");
  });

  it("shows typed instructions as needing verification, masked, never the account number", () => {
    const { rt, cleo, id } = typedFile();
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    const model = buildPayoffSection(rt.ctx, id, cleo);
    expect(model?.instructions).toMatchObject({
      label: "Needs verifying",
      tone: "review",
      rows: [
        { label: "Beneficiary", value: "Harbor Example Servicing" },
        { label: "Bank", value: "First Example Bank" },
        { label: "Routing", value: "•••••2461" },
        { label: "Account", value: "•••4417" },
        {
          label: "Phone on the instructions",
          value: expect.stringContaining("never used to check a call"),
        },
      ],
      entry: expect.stringMatching(/^Typed in by Cleo Closer on /),
    });
    expect(JSON.stringify(model)).not.toContain("0123454417");
    expect(JSON.stringify(model)).not.toContain("135792461");
    expect(model?.defaults).toMatchObject({
      beneficiary: "Harbor Example Servicing",
      bankName: "First Example Bank",
    });
  });

  it("flags a document read that gave only the last four digits after typed ones were verified", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, {
      name: "Harbor",
      phone: "555-010-0188",
      phoneSource: "Website",
    });
    enterPaymentInstructions(rt.ctx, cleo, id, WIRE, KEY);
    recordCallBack(rt.ctx, max, id, "555-010-0188");
    verifyNewInstructions(rt.ctx, max, id);
    expect(buildPayoffSection(rt.ctx, id, cleo)?.instructions?.partial).toBeNull();
    wireReading(rt, id);
    acceptReadInstructions(rt.ctx, cleo, id);
    const model = buildPayoffSection(rt.ctx, id, cleo)?.instructions;
    expect(model).toMatchObject({ label: "Change held, needs verifying" });
    expect(model?.partial).toMatch(/Type the full account number/);
  });

  it("walks through verified, and then a held change", () => {
    const { rt, cleo, max, id } = typedFile();
    enterPayoffLender(rt.ctx, cleo, id, {
      name: "Harbor",
      phone: "555-010-0188",
      phoneSource: "Website",
    });
    enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, bankName: "", phone: "" }, KEY);
    recordCallBack(rt.ctx, max, id, "555-010-0188");
    verifyNewInstructions(rt.ctx, max, id);
    const verified = buildPayoffSection(rt.ctx, id, cleo)?.instructions;
    expect(verified).toMatchObject({ label: "Verified by phone", tone: "clear" });
    expect(verified?.rows.map((r) => r.label)).toEqual(["Beneficiary", "Routing", "Account"]);
    enterPaymentInstructions(rt.ctx, cleo, id, { ...WIRE, account: "000999908888" }, KEY);
    expect(buildPayoffSection(rt.ctx, id, cleo)?.instructions).toMatchObject({
      label: "Change held, needs verifying",
      tone: "held",
    });
  });

  it("shows what the AI read with its quotes and pages, and when it can be accepted", () => {
    const { rt, cleo, id } = typedFile();
    wireReading(rt, id);
    const model = buildPayoffSection(rt.ctx, id, cleo);
    expect(model?.read).toEqual({
      rows: [
        {
          label: "Beneficiary",
          value: "Harbor Example Servicing",
          quote: "beneficiary_name: Harbor Example Servicing",
          page: 2,
        },
        { label: "Bank", value: "Not read with confidence", quote: "", page: null },
        {
          label: "Routing number",
          value: "135792461",
          quote: "routing_number: 135792461",
          page: 2,
        },
        {
          label: "Last four of the account",
          value: "4417",
          quote: "account_last_four: 4417",
          page: 2,
        },
      ],
      problem: null,
      inUse: false,
    });
  });

  it("warns when a part was not read, or the routing number fails its check", () => {
    const { rt, cleo, id } = typedFile();
    wireReading(rt, id, "135792461", null);
    expect(buildPayoffSection(rt.ctx, id, cleo)?.read?.problem).toMatch(/Type them in instead/);
    wireReading(rt, id, "123456789");
    expect(buildPayoffSection(rt.ctx, id, cleo)?.read?.problem).toMatch(/check digit/);
  });
});
