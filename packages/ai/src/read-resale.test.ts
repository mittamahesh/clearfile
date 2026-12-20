import { describe, expect, it } from "vitest";
import { readResalePackage } from "./read-resale";
import { RecordedTransport } from "./recorded-transport";
import { buildResaleRequest, RESALE_VARIANTS } from "./resale-prompts";
import { resaleCase } from "./resale-support";
import { SCAN_REASON } from "./scan-rule";

describe("readResalePackage", () => {
  it("accepts every value that both reads give with a quote on the page", async () => {
    const { input, answer, transportFor } = resaleCase();
    const reading = await readResalePackage(input, transportFor([answer, answer]));
    const states = Object.fromEntries(
      Object.entries(reading.certificate).map(([key, value]) => [key, value.status]),
    );
    expect(states).toEqual(Object.fromEntries(Object.keys(states).map((key) => [key, "accepted"])));
    expect(reading.certificate.regular_assessment_amount?.value).toBe("250.00");
    expect(reading.certificate.regular_assessment_period?.value).toBe("quarterly");
    expect(reading.certificate.first_refusal?.value).toBe("no");
    expect(reading.certificate.foreclosure_allowed?.value).toBe("yes");
    expect(reading.certificate.signature_date?.value).toBe("2026-12-01");
    expect(reading.certificate.total_due_unpaid?.page).toBe(2);
    expect(reading.reads.map((read) => read.ok)).toEqual([true, true]);
  });
});

type Answer = {
  certificate: Record<string, { value: string | null; quote: string | null; page: number | null }>;
  documents: { kind: string; title: string; titleQuote: string; titlePage: number }[];
  fees: unknown[];
  policies: { policyNumber: { value: string }; expiry: { value: string } }[];
  parties: unknown[];
};

/** A copy of the oracle answer a test can change without touching the other read's copy. */
const copy = (answer: unknown): Answer => structuredClone(answer) as Answer;

describe("readResalePackage, when the reads cannot be trusted", () => {
  it("never accepts a checkbox whose quote does not show the answer", async () => {
    const { input, answer, transportFor } = resaleCase();
    const lying = copy(answer);
    const box = lying.certificate.first_refusal;
    if (box !== undefined) box.value = "yes";
    const reading = await readResalePackage(input, transportFor([lying, lying]));
    expect(reading.certificate.first_refusal).toMatchObject({ status: "needs-human", value: null });
    expect(reading.certificate.first_refusal?.reason).toContain("could not be verified");
  });

  it("sends a value to a person when the two reads disagree", async () => {
    const { input, answer, transportFor } = resaleCase();
    const other = copy(answer);
    const quote = other.certificate.reserves?.quote ?? null;
    other.certificate.reserves = { value: "999.00", quote, page: 2 };
    const reading = await readResalePackage(input, transportFor([answer, other]));
    expect(reading.certificate.reserves?.status).toBe("needs-human");
    expect(reading.certificate.reserves?.candidates).toHaveLength(2);
  });

  it("rejects a quote that is not on the page, even when both reads repeat it", async () => {
    const { input, answer, transportFor } = resaleCase();
    const invented = copy(answer);
    invented.certificate.total_due_unpaid = {
      value: "0.00",
      quote: "Total due and unpaid on the Property: $0.00",
      page: 2,
    };
    const reading = await readResalePackage(input, transportFor([invented, invented]));
    expect(reading.certificate.total_due_unpaid).toMatchObject({
      status: "needs-human",
      value: null,
    });
  });

  it("is unknown where no read found anything, never zero", async () => {
    const { input, answer, transportFor } = resaleCase();
    const quiet = copy(answer);
    quiet.certificate.special_assessment = { value: null, quote: null, page: null };
    const reading = await readResalePackage(input, transportFor([quiet, quiet]));
    expect(reading.certificate.special_assessment).toMatchObject({
      status: "unknown",
      value: null,
    });
  });

  it("keeps working when one read fails, and accepts nothing it could not confirm", async () => {
    const { input, answer, transportFor } = resaleCase();
    const reading = await readResalePackage(input, transportFor([answer, "not json at all"]));
    expect(reading.reads.map((read) => read.ok)).toEqual([true, false]);
    expect(reading.reads[1]?.error).toContain("not valid JSON");
    expect(Object.values(reading.certificate).every((value) => value.status !== "accepted")).toBe(
      true,
    );
    expect(reading.certificate.first_refusal?.reason).toContain("failed");
  });

  it("does not throw when both reads fail", async () => {
    const { input, transportFor } = resaleCase();
    const reading = await readResalePackage(input, transportFor(["no", "no"]));
    expect(reading.reads.every((read) => !read.ok)).toBe(true);
    expect(reading.policies).toEqual([]);
    expect(reading.documents).toEqual([]);
  });

  it("reports a transport that throws as a failed read", async () => {
    const { input } = resaleCase();
    const transport = {
      complete: async () => {
        throw new Error("the gateway is down");
      },
    };
    const reading = await readResalePackage(input, transport);
    expect(reading.reads.map((read) => read.error)).toEqual([
      "the gateway is down",
      "the gateway is down",
    ]);
    expect(reading.certificate.first_refusal?.status).toBe("unknown");
  });

  it("needs exactly two reads", async () => {
    const { input, transportFor, answer } = resaleCase();
    await expect(
      readResalePackage(input, transportFor([answer, answer]), { variants: [] }),
    ).rejects.toThrow(RangeError);
  });

  it("never accepts a value quoted from a scanned page", async () => {
    const { input, answer } = resaleCase();
    const scanned = {
      ...input,
      pages: input.pages.map((page) =>
        page.page === 2 ? { ...page, source: "scan" as const } : page,
      ),
    };
    const transport = new RecordedTransport();
    for (const variant of RESALE_VARIANTS) {
      transport.record(buildResaleRequest(scanned, variant), JSON.stringify(answer));
    }
    const reading = await readResalePackage(scanned, transport);
    expect(reading.certificate.total_due_unpaid).toMatchObject({
      status: "needs-human",
      value: null,
      reason: SCAN_REASON,
    });
    // Page 3 is text, so what the reads quote from it is still accepted.
    expect(reading.certificate.signature_date?.status).toBe("accepted");
  });
});

describe("readResalePackage, the lists", () => {
  it("lists the parts of the package once both reads confirm their titles", async () => {
    const { input, answer, transportFor } = resaleCase({ duplicateInsurance: true });
    const reading = await readResalePackage(input, transportFor([answer, answer]));
    expect(reading.documents.map((part) => part.kind)).toEqual([
      "resale-certificate",
      "restrictions",
      "bylaws",
      "rules",
      "budget",
      "insurance-certificate",
      "insurance-certificate",
    ]);
    expect(reading.documents.every((part) => part.confirmedBy === 2)).toBe(true);
  });

  it("drops a part whose title is not on the page the model cited", async () => {
    const { input, answer, transportFor } = resaleCase();
    const invented = copy(answer);
    invented.documents.push({
      kind: "balance-sheet",
      title: "Balance Sheet",
      titleQuote: "Balance Sheet",
      titlePage: 5,
    });
    const reading = await readResalePackage(input, transportFor([invented, invented]));
    expect(reading.documents.map((part) => part.kind)).not.toContain("balance-sheet");
  });

  it("marks a part that only one read saw", async () => {
    const { input, answer, transportFor } = resaleCase();
    const fewer = copy(answer);
    fewer.documents = fewer.documents.filter((part) => part.kind !== "bylaws");
    const reading = await readResalePackage(input, transportFor([answer, fewer]));
    expect(reading.documents.find((part) => part.kind === "bylaws")?.confirmedBy).toBe(1);
  });

  it("itemises the fees, and sends a payee only one read gave to a person", async () => {
    const { input, answer, transportFor } = resaleCase();
    const reading = await readResalePackage(input, transportFor([answer, answer]));
    expect(reading.fees.map((fee) => fee.amount.value)).toEqual(["250.00", "75.00", "50.00"]);
    expect(reading.fees[0]?.payee.status).toBe("accepted");
    expect(reading.fees[2]?.payee.status).toBe("unknown");
  });

  it("reads each policy with its dates and limits", async () => {
    const { input, answer, transportFor } = resaleCase();
    const reading = await readResalePackage(input, transportFor([answer, answer]));
    expect(reading.policies.map((policy) => policy.type)).toEqual([
      "general-liability",
      "property",
      "umbrella",
    ]);
    const property = reading.policies[1];
    expect(property?.expiry).toMatchObject({ status: "accepted", value: "2026-06-30" });
    expect(property?.limits.length).toBeGreaterThan(0);
  });

  it("sends a policy date the reads disagree on to a person", async () => {
    const { input, answer, transportFor } = resaleCase();
    const other = copy(answer);
    const policy = other.policies[0];
    if (policy !== undefined) policy.expiry = { value: "2027-02-02" };
    const reading = await readResalePackage(input, transportFor([answer, other]));
    expect(reading.policies[0]?.expiry.status).toBe("needs-human");
  });

  it("reads who to pay and who manages, by role", async () => {
    const { input, answer, transportFor } = resaleCase({ duplicateInsurance: true });
    const reading = await readResalePackage(input, transportFor([answer, answer]));
    const remit = reading.parties.filter((party) => party.role === "remit-to");
    expect(remit.map((party) => party.address.value)).toEqual([
      "PO Box 4410, Anytown, TX 75000",
      "3300 Placeholder Plaza, Suite 9, Anytown, TX 75001",
    ]);
    expect(reading.parties.find((party) => party.role === "manager")?.address.status).toBe(
      "unknown",
    );
  });
});
