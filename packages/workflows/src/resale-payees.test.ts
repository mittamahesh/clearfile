import { describe, expect, it } from "vitest";
import type { Fact, PartyFact, ResaleFacts } from "./resale-facts";
import { paymentFlags } from "./resale-payees";
import { fact } from "./resale-support";

const party = (
  id: string,
  role: PartyFact["role"],
  name: string | null,
  address: string | null,
  page = 2,
): PartyFact => ({
  id,
  role,
  name: fact(name, { page }),
  address: fact(address, { page }),
});

const base = (
  parties: PartyFact[],
  agent: Fact | null = fact("Example Management LLC", { page: 3 }),
): ResaleFacts =>
  ({
    certificate: agent === null ? {} : { agent_name: agent },
    parties,
    fees: [],
    policies: [],
    documents: [],
  }) as unknown as ResaleFacts;

const codes = (facts: ResaleFacts) => paymentFlags(facts).map((flag) => flag.code);

describe("paymentFlags", () => {
  it("says nothing when every document gives the same address and manager", () => {
    const facts = base([
      party(
        "p1",
        "remit-to",
        "Sample Ridge Homeowners Association",
        "PO Box 4410, Anytown, TX 75000",
        2,
      ),
      party(
        "p2",
        "remit-to",
        "Sample Ridge Homeowners Association",
        "P.O. Box 4410 Anytown TX 75000",
        7,
      ),
      party("p3", "manager", "Example Management, LLC", null, 7),
    ]);
    expect(codes(facts)).toEqual([]);
  });

  it("flags two different addresses with the phone rule, and never calls anything verified", () => {
    const facts = base([
      party("p1", "remit-to", "Sample Ridge HOA", "PO Box 4410, Anytown, TX 75000", 2),
      party("p2", "remit-to", "Sample Ridge HOA", "3300 Placeholder Plaza, Anytown, TX 75001", 7),
    ]);
    const [flag] = paymentFlags(facts);
    expect(flag).toMatchObject({ code: "payment-address-differs", severity: "high" });
    expect(flag?.detail).toContain("Verify by phone to a number you already trust");
    expect(flag?.evidence.map((e) => e.page)).toEqual([2, 7]);
    expect(JSON.stringify(flag)).not.toMatch(/is verified|marked verified as/);
  });

  it("flags two different payee names", () => {
    const facts = base([
      party("p1", "remit-to", "Sample Ridge HOA", "PO Box 1", 2),
      party("p2", "remit-to", "Other Payee Co", "PO Box 1", 7),
    ]);
    expect(codes(facts)).toEqual(["payee-name-differs"]);
  });

  it("flags a manager who differs from the managing agent on the form", () => {
    const facts = base([party("p1", "manager", "Placeholder Property Services", null, 7)]);
    expect(codes(facts)).toEqual(["manager-differs"]);
  });

  it("counts the same value on the same page once", () => {
    const facts = base([party("p1", "manager", "Example Management LLC", null, 3)]);
    expect(codes(facts)).toEqual([]);
  });

  it("compares only values that were read: an unknown address is not a difference", () => {
    const facts = base([
      party("p1", "remit-to", null, "PO Box 4410", 2),
      party("p2", "remit-to", null, null, 7),
    ]);
    expect(codes(facts)).toEqual([]);
  });

  it("works when the form's agent name was never read", () => {
    expect(codes(base([party("p1", "manager", "Someone", null, 7)], null))).toEqual([]);
    expect(codes(base([], fact(null)))).toEqual([]);
  });

  it("evidence with no page still reads", () => {
    const facts = base([
      party("p1", "remit-to", "A", "PO Box 1", 2),
      {
        ...party("p2", "remit-to", "A", "PO Box 2", 7),
        address: fact("PO Box 2", { page: null, quote: null }),
      },
    ]);
    expect(paymentFlags(facts)[0]?.evidence.at(-1)?.label).toBe("Pay to address");
  });
});
