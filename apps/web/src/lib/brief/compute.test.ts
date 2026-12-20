import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeBrief } from "./compute";
import { clearInput, field, reading } from "./input-fixture";
import { type BriefInput, GATE_IDS, type Gate, type GateId, type Req } from "./types";

const gateOf = (input: BriefInput, id: GateId): Gate => {
  const found = computeBrief(input).gates.find((g) => g.id === id);
  if (found === undefined) throw new Error(`no gate ${id}`);
  return found;
};

const open = (code: string, over: Partial<Req> = {}): Req => ({
  code,
  label: code,
  open: true,
  received: false,
  dueAt: "2026-12-24",
  ownerRole: "processor",
  askedOn: null,
  ...over,
});

const without = (kind: keyof BriefInput["readings"]): BriefInput["readings"] => {
  const { [kind]: _gone, ...rest } = clearInput().readings;
  return rest;
};

describe("headline", () => {
  it("is Ready to close only when every row is clear", () => {
    const brief = computeBrief(clearInput());
    expect(brief.gates.map((g) => g.id)).toEqual([...GATE_IDS]);
    expect(brief.gates.every((g) => g.state === "clear")).toBe(true);
    expect(brief.headline).toMatchObject({ kind: "ready", label: "Ready to close", tone: "clear" });
    expect(brief.next).toEqual([]);
  });

  it("counts what needs a person and says Not ready", () => {
    const brief = computeBrief(
      clearInput({
        readings: without("commitment"),
        schedule: null,
        clock: { ...clearInput().clock, status: "blocked", reason: "Too early." },
      }),
    );
    expect(brief.headline.kind).toBe("not-ready");
    expect(brief.headline.label).toBe("Not ready: 2 things to fix");
    expect(brief.headline.tone).toBe("review");
  });

  it("says one thing, not 1 things", () => {
    const brief = computeBrief(clearInput({ readings: without("commitment"), schedule: null }));
    expect(brief.headline.label).toBe("Not ready: 1 thing to fix");
  });

  it("says Waiting on others when all that remains is out of our hands", () => {
    const brief = computeBrief(
      clearInput({
        readings: without("commitment"),
        schedule: null,
        requirements: [open("commitment", { askedOn: "2026-12-14" })],
      }),
    );
    expect(brief.headline).toMatchObject({
      kind: "waiting",
      label: "Waiting on others",
      tone: "waiting",
    });
    expect(brief.headline.detail).toContain("Title commitment");
    expect(brief.next).toEqual([]);
  });

  it("is red and lists the held wire first", () => {
    const brief = computeBrief(
      clearInput({
        readings: without("commitment"),
        schedule: null,
        instructions: {
          ...(clearInput().instructions as NonNullable<BriefInput["instructions"]>),
          changePending: true,
          requestedLastFour: "2058",
        },
      }),
    );
    expect(brief.headline.tone).toBe("held");
    expect(brief.headline.detail).toContain("The wire changed");
    expect(brief.next[0]?.gateId).toBe("wire");
    expect(brief.next[0]?.label).toContain("Phone the lender at 555-010-0188");
  });

  it("says Closed for a closed file", () => {
    const brief = computeBrief(clearInput({ stage: "post-closing", readings: {} }));
    expect(brief.headline).toMatchObject({ kind: "closed", label: "Closed" });
    expect(brief.next).toEqual([]);
  });

  it("never says ready for a fresh file with nothing read, and says what is missing", () => {
    const fresh = clearInput({
      started: false,
      stage: "intake",
      readings: {},
      requirements: [],
      schedule: null,
      closingDate: null,
      payoff: {
        ...clearInput().payoff,
        status: "not-applicable",
        reason: "none",
        quotedCents: null,
        perDiemCents: null,
      },
      clock: {
        ...clearInput().clock,
        status: "unknown",
        cdReceivedOn: null,
        earliestClosingDate: null,
        reason: "not set",
      },
      instructions: null,
      release: null,
      resale: null,
    });
    const brief = computeBrief(fresh);
    expect(brief.headline.kind).toBe("not-ready");
    expect(brief.gates.filter((g) => g.state === "clear")).toEqual([]);
    expect(brief.gates.map((g) => g.sentence).join(" ")).toMatch(
      /No purchase contract has been read/,
    );
    expect(gateOf(fresh, "checklist").sentence).toMatch(/built when the file starts/);
    expect(gateOf(fresh, "clock").sentence).toMatch(/closing date is not set/);
  });
});

describe("payoff", () => {
  const p = clearInput().payoff;
  it("is clear when it matches the order and the wire is unchanged", () => {
    const g = gateOf(clearInput(), "payoff");
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain("$198,400.00 (per diem $36.06, good through Dec 28) matches");
    expect(g.evidence).toMatchObject({ page: 1, href: "/files/file-1?doc=doc-payoff#review" });
  });
  it("notes a small difference a person confirmed", () => {
    const input = clearInput({
      payoff: { ...p, varianceCents: -500 },
      varianceFlag: { open: false, documentId: "doc-payoff" },
    });
    const g = gateOf(input, "payoff");
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain("$5.00 below");
    expect(g.sentence).toContain("A person confirmed it.");
  });
  it("needs you when it is above the estimate with the flag open", () => {
    const g = gateOf(
      clearInput({
        payoff: { ...p, quotedCents: 20_391_746, varianceCents: 551_746 },
        varianceFlag: { open: true, documentId: "doc-payoff" },
      }),
      "payoff",
    );
    expect(g).toMatchObject({
      state: "needs-you",
      action: { label: "Confirm the payoff with the lender" },
    });
    expect(g.sentence).toContain("$5,517.46 above the $198,400.00");
  });
  it("needs you when there is no estimate to compare with", () => {
    const g = gateOf(
      clearInput({ payoff: { ...p, estimateCents: null, varianceCents: null } }),
      "payoff",
    );
    expect(g.state).toBe("needs-you");
    expect(g.action?.href).toBe("/files/file-1/settlement");
    const live = gateOf(
      clearInput({ live: true, payoff: { ...p, estimateCents: null, varianceCents: null } }),
      "payoff",
    );
    expect(live.action?.href).toBe("/files/file-1#payoff-amount");
  });
  it("needs you when closing is after the good-through date", () => {
    const g = gateOf(
      clearInput({ payoff: { ...p, stale: true, extraDays: 2, extraInterestCents: 7212 } }),
      "payoff",
    );
    expect(g.state).toBe("needs-you");
    expect(g.sentence).toContain("2 days after that");
    expect(g.sentence).toContain("$72.12");
  });
  it("is held, never clear, when the wire changed", () => {
    const ins = {
      ...(clearInput().instructions as NonNullable<BriefInput["instructions"]>),
      changePending: true,
    };
    const g = gateOf(clearInput({ instructions: ins }), "payoff");
    expect(g).toMatchObject({ state: "needs-you", held: true });
    expect(g.notes[0]?.text).toContain("Payment is held");
    expect(g.action?.label).toContain("Phone the lender");
    const flagged = gateOf(
      clearInput({
        instructions: ins,
        payoff: { ...p, varianceCents: 100 },
        varianceFlag: { open: true, documentId: "doc-payoff" },
      }),
      "payoff",
    );
    expect(flagged.action?.label).toBe("Confirm the payoff with the lender");
    expect(flagged.held).toBe(true);
  });
  it("is not seen when there is no payoff lender", () => {
    const none = { ...p, status: "not-applicable" as const, quotedCents: null, perDiemCents: null };
    const g = gateOf(clearInput({ payoff: none }), "payoff");
    expect(g.state).toBe("not-seen");
    expect(g.action?.href).toBe("/files/file-1/settlement");
    expect(gateOf(clearInput({ payoff: none, live: true }), "payoff").action?.href).toBe(
      "/files/file-1#payoff-lender",
    );
  });
  it("is not seen when the letter has not been read, and waiting once asked", () => {
    const unread = { ...p, status: "unknown" as const, quotedCents: null, perDiemCents: null };
    const base = clearInput({
      payoff: unread,
      readings: without("payoff-letter"),
      requirements: [open("payoff-letter", { dueAt: "2026-12-30" })],
    });
    expect(gateOf(base, "payoff")).toMatchObject({ state: "not-seen" });
    expect(gateOf(base, "payoff").sentence).toContain("needed by Dec 30");
    const asked = clearInput({
      ...base,
      requirements: [open("payoff-letter", { askedOn: "2026-12-14" })],
    });
    expect(gateOf(asked, "payoff")).toMatchObject({ state: "waiting" });
  });
  it("needs you when the letter was read but a figure is unsettled", () => {
    const unsettled = {
      ...p,
      status: "unknown" as const,
      reason: "A figure needs a person.",
      quotedCents: null,
      perDiemCents: null,
    };
    const g = gateOf(clearInput({ payoff: unsettled }), "payoff");
    expect(g.state).toBe("needs-you");
    expect(g.action?.href).toBe("/files/file-1?doc=doc-payoff#review");
  });
});

describe("payment instructions and release", () => {
  const ins = clearInput().instructions as NonNullable<BriefInput["instructions"]>;
  const check = (name: string, status: "pass" | "held", detail = "x.") => ({
    name,
    status,
    detail,
    nextStep: `Fix ${name}`,
  });
  it("is clear when verified and every release check passes", () => {
    const g = gateOf(
      clearInput({ release: { canRelease: true, checks: [check("a", "pass")] } }),
      "wire",
    );
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain("account ending 7316");
  });
  it("is clear with no last four to name", () => {
    const g = gateOf(clearInput({ instructions: { ...ins, verifiedLastFour: null } }), "wire");
    expect(g.state).toBe("clear");
    expect(g.sentence).not.toContain("account ending");
  });
  it("is held when the wire changed, and says whom to phone", () => {
    const g = gateOf(
      clearInput({ instructions: { ...ins, changePending: true, requestedLastFour: "2058" } }),
      "wire",
    );
    expect(g).toMatchObject({ state: "needs-you", held: true });
    expect(g.sentence).toContain("account ending 2058");
    expect(g.sentence).toContain("verified account ends in 7316");
    expect(g.action).toMatchObject({ href: "/money?file=1-test-st" });
  });
  it("is held with nothing verified before, and with no phone on file", () => {
    const g = gateOf(
      clearInput({
        instructions: {
          ...ins,
          changePending: true,
          requestedLastFour: null,
          verifiedLastFour: null,
          hasVerified: false,
          lenderPhone: null,
        },
      }),
      "wire",
    );
    expect(g.sentence).toContain("new instructions");
    expect(g.sentence).toContain("no instructions have been verified yet");
    expect(g.action?.label).toContain("Add the lender's phone number");
    const live = gateOf(
      clearInput({ live: true, instructions: { ...ins, changePending: true, lenderPhone: null } }),
      "wire",
    );
    expect(live.action?.href).toBe("/files/file-1#payoff-lender");
  });
  it("lists the open release checks, leaving the clock to its own row", () => {
    const g = gateOf(
      clearInput({
        release: {
          canRelease: false,
          checks: [
            check("dual-approval", "held", "0 of 2 approvers have approved."),
            check("cd-clock", "held"),
            check("x", "pass"),
          ],
        },
      }),
      "wire",
    );
    expect(g.state).toBe("needs-you");
    expect(g.sentence).toBe("1 release check still open. First: 0 of 2 approvers have approved.");
    expect(g.action?.label).toBe("Fix dual-approval");
    const only = gateOf(
      clearInput({ release: { canRelease: false, checks: [check("cd-clock", "held")] } }),
      "wire",
    );
    expect(only.state).toBe("clear");
  });
  it("is not seen without instructions, and when the gate could not run", () => {
    const none = gateOf(
      clearInput({ instructions: null, readings: without("payoff-letter") }),
      "wire",
    );
    expect(none.state).toBe("not-seen");
    expect(none.action?.href).toBe("/files/file-1#docs");
    const live = gateOf(clearInput({ instructions: null, live: true }), "wire");
    expect(live.action).toMatchObject({
      label: "Enter the payment instructions",
      href: "/files/file-1#payoff-instructions",
    });
    const noGate = gateOf(clearInput({ release: null }), "wire");
    expect(noGate.state).toBe("not-seen");
  });
});

describe("HOA", () => {
  const resale = clearInput().resale as NonNullable<BriefInput["resale"]>;
  const hoaWith = (r: Partial<NonNullable<BriefInput["resale"]>>, over: Partial<BriefInput> = {}) =>
    gateOf(clearInput({ resale: { ...resale, ...r }, ...over }), "hoa");
  it("is clear when the balance is within one assessment and nothing differs", () => {
    const g = hoaWith({});
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain(
      "$250.00 is due and unpaid, against one regular assessment of $250.00 a quarter",
    );
    expect(g.notes[0]?.text).toContain("$375.00");
  });
  it("flags a balance above one assessment, a special assessment, and differing payment details", () => {
    const g = hoaWith(
      {
        totalDue: { cents: 125_000, quote: "Total due: $1,250.00", page: 2 },
        special: {
          text: "$1,800.00 approved for roof repairs",
          quote: "Special: $1,800.00",
          page: 2,
        },
        flags: [
          {
            code: "payment-address-differs",
            severity: "high",
            title: "Payment addresses differ between documents",
            detail: "",
          },
          {
            code: "manager-differs",
            severity: "medium",
            title: "Manager names differ between documents",
            detail: "",
          },
          { code: "total-due-over-one-period", severity: "high", title: "More", detail: "" },
          { code: "duplicate-pages", severity: "info", title: "Dup", detail: "" },
          { code: "insurance-expired", severity: "high", title: "Expired policy", detail: "" },
        ],
      },
      { requirements: [open("hoa-letter", { dueAt: "2026-12-12" })] },
    );
    expect(g.state).toBe("needs-you");
    const text = g.notes.map((n) => n.text).join("\n");
    expect(text).toContain(
      "More than one regular assessment is due: $1,250.00 against $250.00 a quarter",
    );
    expect(text).toContain("Special assessment: $1,800.00 approved for roof repairs");
    expect(text).toContain("Payment addresses differ between documents. Verify by phone");
    expect(text).toContain("Manager names differ between documents. Verify by phone");
    expect(text).toContain("Expired policy.");
    expect(text).toContain("overdue since Dec 12");
    expect(text).not.toContain("Dup");
    expect(g.action?.label).toBe("Verify the HOA payment details by phone, then check the package");
    expect(g.action?.when).toBe("Overdue since Dec 12");
    expect(g.evidence?.page).toBe(2);
  });
  it("does not clear what it cannot read", () => {
    const g = hoaWith({
      certificateSeen: false,
      totalDue: { cents: null, quote: null, page: null },
      regular: { cents: null, period: null, quote: null, page: null },
      special: { text: null, quote: null, page: null },
      transferFeeTotalCents: null,
      transferFeeReason: "2 of 3 fee amounts were not read.",
    });
    expect(g.state).toBe("needs-you");
    const text = g.notes.map((n) => n.text).join("\n");
    expect(text).toContain("resale certificate form was not seen");
    expect(text).toContain("balance due on the certificate is not known");
    expect(text).toContain("regular assessment is not known");
    expect(text).toContain("special assessment is not known");
    expect(text).toContain("have no total. 2 of 3");
    expect(g.action?.label).toBe("Check the HOA figures");
  });
  it("shows an unknown period as printed and a quarter as a quarter", () => {
    expect(hoaWith({ regular: { ...resale.regular, period: "weekly" } }).sentence).toContain(
      "250.00 weekly",
    );
    expect(hoaWith({ regular: { ...resale.regular, period: null } }).sentence).toContain(
      "$250.00.",
    );
    expect(hoaWith({ special: { text: "n/a", quote: null, page: null } }).state).toBe("clear");
    expect(
      hoaWith({ special: { text: "Yes, pending", quote: null, page: null } }).notes.some(
        (n) => n.evidence !== undefined,
      ),
    ).toBe(false);
  });
  it("waits on the letter once asked, and is not seen while the letter is not due", () => {
    const asked = hoaWith({}, { requirements: [open("hoa-letter", { askedOn: "2026-12-15" })] });
    expect(asked).toMatchObject({ state: "waiting", action: { who: "Others" } });
    expect(asked.sentence).toContain("asked for on Dec 15");
    const early = hoaWith({}, { requirements: [open("hoa-letter", { dueAt: "2026-12-30" })] });
    expect(early.state).toBe("not-seen");
    expect(early.action?.label).toBe("Add the HOA letter");
  });
  it("reads a monthly HOA statement when there is no resale package", () => {
    const stmt = (due: string, dues: string) =>
      clearInput({
        resale: null,
        readings: {
          ...clearInput().readings,
          "hoa-statement": reading("doc-hoa", {
            balance_due: field(due),
            monthly_dues: field(dues),
          }),
        },
      });
    expect(gateOf(stmt("0.00", "120.00"), "hoa").state).toBe("clear");
    const over = gateOf(stmt("360.00", "120.00"), "hoa");
    expect(over.state).toBe("needs-you");
    expect(over.action?.href).toBe("/files/file-1#docs");
    const bad = clearInput({
      resale: null,
      readings: {
        ...clearInput().readings,
        "hoa-statement": reading("doc-hoa", {
          balance_due: { status: "needs-human", value: null, quote: null, page: null },
          monthly_dues: field("120.00"),
        }),
      },
    });
    expect(gateOf(bad, "hoa").state).toBe("needs-you");
  });
  it("is not seen with nothing read, waiting once asked, and needs you when overdue", () => {
    const none = (reqs: Req[]) => gateOf(clearInput({ resale: null, requirements: reqs }), "hoa");
    const unseen = none([]);
    expect(unseen).toMatchObject({
      state: "not-seen",
      action: { label: "Read the HOA resale package", href: "/files/file-1/resale" },
    });
    expect(none([open("hoa-letter", { askedOn: "2026-12-14" })]).state).toBe("waiting");
    expect(none([open("hoa-letter", { dueAt: "2026-12-12" })]).state).toBe("needs-you");
    expect(none([open("hoa-letter", { received: true })]).state).toBe("needs-you");
  });
});

describe("title commitment", () => {
  const schedule = (r: number, e: number) => ({
    documentId: "doc-commitment",
    requirements: Array.from({ length: r }, (_, n) => ({
      text: `${n + 1}. Pay the mortgage ${n}`,
      page: 2,
    })),
    exceptions: Array.from({ length: e }, (_, n) => ({ text: `${n + 1}. Easement ${n}`, page: 2 })),
  });
  it("is clear only when Schedule B lists nothing", () => {
    expect(gateOf(clearInput(), "title").state).toBe("clear");
  });
  it("needs you with requirements and exceptions open, each with its page", () => {
    const g = gateOf(clearInput({ schedule: schedule(2, 1) }), "title");
    expect(g.state).toBe("needs-you");
    expect(g.sentence).toContain("2 requirements and 1 exception");
    expect(g.notes[0]).toMatchObject({
      text: "Requirement: Pay the mortgage 0",
      evidence: { page: 2, quote: "1. Pay the mortgage 0" },
    });
    expect(g.notes[2]?.text).toBe("Exception: Easement 0");
  });
  it("is unknown, not clear, when Schedule B cannot be found or a value is unsettled", () => {
    expect(gateOf(clearInput({ schedule: null }), "title").sentence).toContain(
      "could not be found",
    );
    const unsettled = clearInput({
      readings: {
        ...clearInput().readings,
        commitment: reading("doc-commitment", {
          commitment_number: { status: "needs-human", value: null, quote: null, page: null },
        }),
      },
    });
    expect(gateOf(unsettled, "title")).toMatchObject({
      state: "needs-you",
      action: { label: "Check the commitment" },
    });
  });
  it("is not seen without a commitment", () => {
    expect(
      gateOf(clearInput({ readings: without("commitment"), schedule: null }), "title").state,
    ).toBe("not-seen");
  });
});

describe("liens, taxes and city or county", () => {
  const withLien = (
    fields: Record<string, ReturnType<typeof field>>,
    extra: Partial<BriefInput["readings"]> = {},
  ) =>
    clearInput({
      readings: {
        ...clearInput().readings,
        "lien-search-report": reading("doc-lien", {
          ...clearInput().readings["lien-search-report"]?.fields,
          ...fields,
        }),
        ...extra,
      },
    });
  it("is clear when every line is clear, and shows the tax bill", () => {
    const g = gateOf(
      withLien(
        {},
        {
          "tax-bill": reading("doc-tax", {
            tax_amount: field("6120.50"),
            due_date: field("2027-01-26"),
          }),
        },
      ),
      "liens",
    );
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain("Lien search of Dec 13");
    expect(g.notes[0]?.text).toBe("Tax bill $6,120.50, due Jan 26.");
    expect(
      gateOf(
        withLien({}, { "tax-bill": reading("doc-tax", { tax_amount: field("6120.50") }) }),
        "liens",
      ).notes[0]?.text,
    ).toBe("Tax bill $6,120.50.");
  });
  it("needs you when a line is not clear or not read", () => {
    const g = gateOf(
      withLien({
        tax_status_current_year: field("unpaid"),
        utility_status: { status: "unknown", value: null, quote: null, page: null },
      }),
      "liens",
    );
    expect(g.state).toBe("needs-you");
    expect(g.sentence).toContain("2 things need a look");
    expect(g.notes[0]?.text).toBe("This year's property taxes: unpaid.");
    expect(g.notes[1]?.text).toBe("Utilities: not read with confidence.");
    expect(g.evidence).not.toBeNull();
    const one = gateOf(withLien({ permit_status: field("open-or-expired-permits") }), "liens");
    expect(one.sentence).toContain("one thing needs a look");
  });
  it("treats a missing line as unknown", () => {
    const only = clearInput({
      readings: {
        ...clearInput().readings,
        "lien-search-report": reading("doc-lien", { as_of_date: field("2026-12-13") }),
      },
    });
    expect(gateOf(only, "liens").state).toBe("needs-you");
    const noDate = withLien({
      as_of_date: { status: "unknown", value: null, quote: null, page: null },
    });
    expect(gateOf(noDate, "liens").sentence).toContain("Lien search:");
  });
  it("reads the city or county reply", () => {
    const city = (
      finding:
        | ReturnType<typeof field>
        | { status: "unknown"; value: null; quote: null; page: null },
    ) => withLien({}, { "municipal-search-response": reading("doc-city", { finding }) });
    expect(gateOf(city(field("none-found")), "liens").state).toBe("clear");
    expect(gateOf(city(field("items-found")), "liens").notes[0]?.text).toContain("it found items");
    expect(
      gateOf(city({ status: "unknown", value: null, quote: null, page: null }), "liens").notes[0]
        ?.text,
    ).toContain("not read with confidence");
    expect(
      gateOf(withLien({}, { "municipal-search-response": reading("doc-city", {}) }), "liens").state,
    ).toBe("needs-you");
  });
  it("is not seen without a lien search, even with a city reply", () => {
    const g = gateOf(
      clearInput({
        readings: {
          ...without("lien-search-report"),
          "municipal-search-response": reading("doc-city", { finding: field("none-found") }),
        },
      }),
      "liens",
    );
    expect(g.state).toBe("not-seen");
    expect(g.sentence).toContain("does not replace it");
    expect(gateOf(clearInput({ readings: without("lien-search-report") }), "liens").sentence).toBe(
      "No lien search report has been read yet.",
    );
  });
});

describe("contract", () => {
  it("is clear with a dated contract, with or without a price", () => {
    const g = gateOf(clearInput(), "contract");
    expect(g.state).toBe("clear");
    expect(g.sentence).toContain("dated Dec 5 is on file for $412,000.00");
    const bare = clearInput({
      readings: {
        ...clearInput().readings,
        "purchase-contract": reading("doc-contract", { contract_date: field("2026-12-05") }),
      },
    });
    expect(gateOf(bare, "contract").sentence).not.toContain(" for $");
    const odd = clearInput({
      readings: {
        ...clearInput().readings,
        "purchase-contract": reading("doc-contract", { contract_date: field("December fifth") }),
      },
    });
    expect(gateOf(odd, "contract").sentence).toContain("dated December fifth");
  });
  it("needs you when the date is not settled", () => {
    const g = gateOf(
      clearInput({
        readings: {
          ...clearInput().readings,
          "purchase-contract": reading("doc-contract", { purchase_price: field("1.00") }),
        },
      }),
      "contract",
    );
    expect(g).toMatchObject({ state: "needs-you", action: { label: "Check the contract" } });
  });
  it("is not seen, overdue or waiting without one", () => {
    const base = { readings: without("purchase-contract") };
    expect(gateOf(clearInput(base), "contract").state).toBe("not-seen");
    expect(
      gateOf(
        clearInput({ ...base, requirements: [open("purchase-contract", { dueAt: "2026-12-01" })] }),
        "contract",
      ),
    ).toMatchObject({
      state: "needs-you",
      sentence: expect.stringContaining("overdue since Dec 1"),
    });
    expect(
      gateOf(
        clearInput({
          ...base,
          requirements: [open("purchase-contract", { askedOn: "2026-12-02" })],
        }),
        "contract",
      ).state,
    ).toBe("waiting");
  });
  it("offers the drafted follow-up when one waits", () => {
    const draft = {
      id: "d1",
      to: "x",
      recipient: "Dana (HOA manager)",
      subject: "s",
      body: "b",
      requirementCode: "purchase-contract",
      writtenBy: "Pat",
      approver: "Cleo",
    };
    const g = gateOf(
      clearInput({
        readings: without("purchase-contract"),
        requirements: [open("purchase-contract", { dueAt: "2026-12-01" })],
        drafts: [draft],
      }),
      "contract",
    );
    expect(g.action).toMatchObject({
      label: "Approve the drafted follow-up for the purchase contract",
      who: "Cleo",
    });
    const nobody = gateOf(
      clearInput({
        readings: without("purchase-contract"),
        requirements: [open("purchase-contract", { dueAt: "2026-12-01" })],
        drafts: [{ ...draft, approver: null }],
      }),
      "contract",
    );
    expect(nobody.action?.who).toBe("A second person");
  });
});

describe("Closing Disclosure clock", () => {
  const c = clearInput().clock;
  it("is clear, or needs you when closing is too early", () => {
    expect(gateOf(clearInput(), "clock").state).toBe("clear");
    expect(
      gateOf(clearInput({ clock: { ...c, status: "blocked", reason: "Too early." } }), "clock"),
    ).toMatchObject({ state: "needs-you", sentence: "Too early." });
  });
  it("is unknown until the disclosure is delivered", () => {
    const unknown = {
      ...c,
      status: "unknown" as const,
      cdReceivedOn: null,
      earliestClosingDate: null,
      reason: "Not delivered.",
    };
    const g = gateOf(
      clearInput({ clock: unknown, requirements: [open("closing-disclosure")] }),
      "clock",
    );
    expect(g).toMatchObject({ state: "not-seen", sentence: "Not delivered." });
    expect(
      gateOf(
        clearInput({
          clock: unknown,
          requirements: [open("closing-disclosure", { askedOn: "2026-12-15" })],
        }),
        "clock",
      ).state,
    ).toBe("waiting");
  });
  it("needs you when the closing date is not set", () => {
    const g = gateOf(clearInput({ closingDate: null }), "clock");
    expect(g).toMatchObject({ state: "needs-you", action: { href: "/files/new?file=file-1" } });
  });
});

describe("rest of the checklist", () => {
  it("is clear with nothing left, or with other items done", () => {
    expect(gateOf(clearInput({ requirements: [], started: true }), "checklist").state).toBe(
      "not-seen",
    );
    expect(
      gateOf(
        clearInput({ requirements: [open("purchase-contract", { open: false })] }),
        "checklist",
      ).sentence,
    ).toBe("No other checklist items on this file.");
    expect(gateOf(clearInput(), "checklist").sentence).toBe("1 other checklist item done.");
  });
  it("ranks overdue first, then unknown, then waiting", () => {
    const g = (reqs: Req[]) => gateOf(clearInput({ requirements: reqs }), "checklist");
    const late = open("a", { dueAt: "2026-12-01", ownerRole: "closer" });
    const soon = open("b");
    const asked = open("c", { askedOn: "2026-12-10" });
    expect(g([asked, soon, late])).toMatchObject({
      state: "needs-you",
      action: { who: "Closer", when: "Overdue since Dec 1" },
    });
    expect(g([asked, soon]).state).toBe("not-seen");
    expect(g([asked])).toMatchObject({ state: "waiting", action: { who: "Others", when: null } });
    expect(g([late, soon]).sentence).toContain("2 checklist items still open");
  });
  it("is unknown before the file starts", () => {
    expect(gateOf(clearInput({ started: false }), "checklist").action?.href).toBe(
      "/files/new?file=file-1",
    );
  });
});

describe("do next", () => {
  const draft = {
    id: "d1",
    to: "Dana <dana@example.test>",
    recipient: "Dana (HOA manager)",
    subject: "HOA letter",
    body: "Please send it.",
    requirementCode: "hoa-letter",
    writtenBy: "Pat",
    approver: "Cleo",
  };
  it("puts a drafted follow-up beside its row and shows the message", () => {
    const brief = computeBrief(
      clearInput({
        resale: null,
        requirements: [open("hoa-letter", { dueAt: "2026-12-12" })],
        drafts: [draft],
      }),
    );
    const step = brief.next.find((s) => s.draft !== null);
    expect(step).toMatchObject({
      label: "Approve the drafted follow-up to Dana (HOA manager)",
      who: "Cleo",
      gateId: "hoa",
      href: "/files/file-1#follow-ups",
    });
    expect(step?.draft?.body).toBe("Please send it.");
    expect(brief.next.filter((s) => s.href === "/files/file-1#follow-ups")).toHaveLength(1);
  });
  it("keeps a draft for a row that is clear or unknown to its code", () => {
    const brief = computeBrief(
      clearInput({
        drafts: [
          { ...draft, requirementCode: null, approver: null },
          { ...draft, id: "d2", requirementCode: "commitment" },
        ],
      }),
    );
    expect(brief.headline.kind).toBe("ready");
    expect(brief.next.map((s) => s.gateId)).toEqual(["checklist", "title"]);
    expect(brief.next[0]?.who).toBe("A second person");
  });
  it("is at most three, most urgent first", () => {
    const brief = computeBrief(
      clearInput({ readings: {}, schedule: null, instructions: null, release: null, resale: null }),
    );
    expect(brief.next.length).toBeLessThanOrEqual(3);
    const states = brief.next.map((s) => brief.gates.find((g) => g.id === s.gateId)?.state);
    expect(states.every((s) => s === "needs-you" || s === "not-seen")).toBe(true);
  });
});

describe("unknown is never ready (property)", () => {
  const kinds = ["purchase-contract", "commitment", "lien-search-report", "payoff-letter"] as const;
  it("any file with a missing reading, no instructions, an unknown payoff or clock is not ready", () => {
    fc.assert(
      fc.property(
        fc.subarray([...kinds], { minLength: 0, maxLength: 3 }),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (dropped, noInstructions, noPayoff, noClock, noResale) => {
          const base = clearInput();
          const readings = Object.fromEntries(
            Object.entries(base.readings).filter(
              ([k]) => !dropped.includes(k as (typeof kinds)[number]),
            ),
          );
          const input = clearInput({
            readings,
            instructions: noInstructions ? null : base.instructions,
            payoff: noPayoff
              ? { ...base.payoff, status: "unknown", quotedCents: null, perDiemCents: null }
              : base.payoff,
            clock: noClock ? { ...base.clock, status: "unknown" } : base.clock,
            resale: noResale ? null : base.resale,
          });
          const unknown =
            dropped.some((k) => k !== "payoff-letter") ||
            noInstructions ||
            noPayoff ||
            noClock ||
            noResale;
          const brief = computeBrief(input);
          if (unknown) expect(brief.headline.kind).not.toBe("ready");
          if (brief.headline.kind === "ready") {
            expect(brief.gates.every((g) => g.state === "clear")).toBe(true);
          }
        },
      ),
    );
  });
  it("ready always means every row is clear, whatever the mix of states", () => {
    fc.assert(
      fc.property(fc.subarray([...GATE_IDS]), (broken) => {
        const patch: Partial<BriefInput> = {};
        if (broken.includes("payoff"))
          patch.payoff = {
            ...clearInput().payoff,
            status: "unknown",
            quotedCents: null,
            perDiemCents: null,
          };
        if (broken.includes("wire")) patch.instructions = null;
        if (broken.includes("hoa")) patch.resale = null;
        if (broken.includes("title")) patch.schedule = null;
        if (broken.includes("liens")) patch.readings = without("lien-search-report");
        if (broken.includes("clock")) patch.clock = { ...clearInput().clock, status: "unknown" };
        const brief = computeBrief(clearInput(patch));
        const anyUnclear = brief.gates.some((g) => g.state !== "clear");
        expect(brief.headline.kind === "ready").toBe(!anyUnclear);
      }),
    );
  });
});
