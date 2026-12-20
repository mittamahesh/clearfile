import { describe, expect, it } from "vitest";
import { normaliseText } from "./quote";
import { readResalePackage } from "./read-resale";
import { RecordedTransport } from "./recorded-transport";
import { buildResaleRequest, RESALE_VARIANTS } from "./resale-prompts";
import { resaleCase } from "./resale-support";
import { letterSpacePages } from "./spaced-support";
import { looksLetterSpaced } from "./spaced-text";

/**
 * The made-up package with every page letter-spaced, read by two reads whose quotes are clean (the
 * way a model copies spaced text). The answer is the same one the plain package gets.
 */
function spacedCase() {
  const plain = resaleCase();
  const input = {
    id: "package-test",
    pages: letterSpacePages(plain.fixture.pages).map((lines, index) => ({
      page: index + 1,
      lines,
    })),
  };
  const transport = new RecordedTransport();
  for (const variant of RESALE_VARIANTS) {
    transport.record(buildResaleRequest(input, variant), JSON.stringify(plain.answer));
  }
  return { plain, input, transport };
}

type Answer = {
  certificate: Record<string, { value: string | null; quote: string | null; page: number | null }>;
};
/** The made-up answer, as an object a test can change. */
const answerOf = (answer: unknown): Answer => structuredClone(answer) as Answer;

const statuses = (reading: Awaited<ReturnType<typeof readResalePackage>>) =>
  Object.fromEntries(Object.entries(reading.certificate).map(([k, v]) => [k, v.status]));

describe("readResalePackage on a letter-spaced text layer", () => {
  it("makes the pages really look spaced", () => {
    const { input } = spacedCase();
    const spaced = input.pages.filter((page) => looksLetterSpaced(page.lines));
    expect(spaced.length).toBeGreaterThanOrEqual(2);
  });

  it("accepts what it accepts on the plain pages, with the quote on the cited page", async () => {
    const { plain, input, transport } = spacedCase();
    // Control: the plain comparison cannot find the clean quote on the spaced page.
    const control = answerOf(plain.answer).certificate.regular_assessment_amount;
    const page = input.pages.find((candidate) => candidate.page === control?.page);
    expect(
      normaliseText((page?.lines ?? []).join("\n")).includes(normaliseText(control?.quote ?? "x")),
    ).toBe(false);
    const reading = await readResalePackage(input, transport);
    const plainReading = await readResalePackage(
      plain.input,
      plain.transportFor([plain.answer, plain.answer]),
    );
    expect(statuses(reading)).toEqual(statuses(plainReading));
    expect(reading.certificate.regular_assessment_amount).toMatchObject({
      status: "accepted",
      value: "250.00",
    });
    expect(reading.certificate.first_refusal?.value).toBe("no");
    expect(reading.certificate.foreclosure_allowed?.value).toBe("yes");
    expect(reading.fees.length).toBe(plainReading.fees.length);
    expect(reading.policies.length).toBe(plainReading.policies.length);
  });

  it("keeps the page's own spaced text with each candidate", async () => {
    const { input, transport } = spacedCase();
    const reading = await readResalePackage(input, transport);
    const candidate = reading.certificate.regular_assessment_amount?.candidates[0];
    expect(candidate?.onPage).toMatch(/\d/);
    expect(candidate?.onPage).not.toBe(candidate?.quote);
  });

  it("still rejects a quote that is not on the spaced page, even when both reads repeat it", async () => {
    const { plain, input } = spacedCase();
    const invented = answerOf(plain.answer);
    invented.certificate.total_due_unpaid = {
      value: "0.00",
      quote: "Total due and unpaid on the Property: $0.00",
      page: 2,
    };
    const transport = new RecordedTransport();
    for (const variant of RESALE_VARIANTS) {
      transport.record(buildResaleRequest(input, variant), JSON.stringify(invented));
    }
    const reading = await readResalePackage(input, transport);
    expect(reading.certificate.total_due_unpaid).toMatchObject({
      status: "needs-human",
      value: null,
    });
  });

  it("never reads a checkbox from a quote that is not on the page", async () => {
    const { plain, input } = spacedCase();
    const lying = answerOf(plain.answer);
    const box = lying.certificate.first_refusal;
    if (box !== undefined) {
      box.value = "yes";
      box.quote = "Right of first refusal: [X] Yes [ ] No";
    }
    const transport = new RecordedTransport();
    for (const variant of RESALE_VARIANTS) {
      transport.record(buildResaleRequest(input, variant), JSON.stringify(lying));
    }
    const reading = await readResalePackage(input, transport);
    expect(reading.certificate.first_refusal?.status).not.toBe("accepted");
  });
});
