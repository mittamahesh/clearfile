import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { letterSpacePages } from "../packages/ai/src/spaced-support";
import {
  buildResalePackage,
  type ResalePackageOptions,
  resalePackageAnswer,
} from "../packages/fixtures/src/resale-package";
import { gateway, marker } from "./gateway-fixtures";
import { fileIdOf, freshStreet, openNewFile } from "./live-intake-fixtures";
import { textPdf } from "./pdf-fixtures";

// Shared by the resale checks that read a letter-spaced certificate and a mixed bundle. The package
// is the made-up one from packages/fixtures. Nothing here is real.

const stamp = Date.now().toString(36);
let counter = 0;

/** A name only one test uses, so scripts on the shared fake gateway never meet. */
export const freshName = (label: string, project: string): string => {
  counter += 1;
  return `${label}-${stamp}-${project}-${counter}`;
};

export const RESALE_OPTIONS: ResalePackageOptions = {
  propertyExpires: "2020-06-30",
  generalLiabilityExpires: "2098-01-01",
  umbrellaExpires: "2099-06-01",
  duplicateInsurance: true,
};

/**
 * The made-up resale package as the pages of a PDF, and the scripted answer for it (clean quotes,
 * the way a model copies spaced text). With `spaced`, every printed line has its letters pulled
 * apart. The marker line is added after that, so the fake gateway can find it.
 */
export async function resalePages(
  request: Parameters<typeof gateway>[0],
  name: string,
  spaced: boolean,
): Promise<string[][]> {
  const fixture = buildResalePackage(RESALE_OPTIONS);
  const answer = resalePackageAnswer(fixture, RESALE_OPTIONS) as Record<string, unknown>;
  await gateway(request).script(name, { kind: "hoa-statement", fields: {}, answer });
  const pages = spaced ? letterSpacePages(fixture.pages) : fixture.pages.map((lines) => [...lines]);
  pages[0] = [marker(name), ...(pages[0] ?? [])];
  return pages;
}

export const resalePdf = async (
  request: Parameters<typeof gateway>[0],
  name: string,
  spaced: boolean,
): Promise<Buffer> => textPdf(await resalePages(request, name, spaced));

/** Types a new file in and returns its id. */
export async function newTypedFile(page: Page, project: string): Promise<string> {
  await openNewFile(page);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page
    .getByLabel("Property address (required)")
    .fill(`${freshStreet("Ridge", project)}, Round Rock, TX 78664`);
  await page.getByLabel("Buyer").fill("Priya Natarajan");
  await page.getByLabel("Seller").fill("Tomas Brandvold");
  await page.getByLabel("Closing date").fill("2027-06-15");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  return fileIdOf(page);
}

const ACORD_PAGE = (marker: string[], page: number): string[] => [
  ...marker,
  "ACORD CERTIFICATE OF LIABILITY INSURANCE (made up for tests)",
  "Producer: Example Insurance Agency, 555-010-0100",
  "Insured: Sample Ridge Homeowners Association",
  `Page ${page} of 2`,
];

export type MixedBundle = {
  pdf: Buffer;
  /** The pages of the whole PDF, and the first and last page of the certificate inside it. */
  pageCount: number;
  certificate: { first: number; last: number };
};

/**
 * A made-up mixed PDF: an insurance certificate (2 pages), a directory form, a welcome letter, a
 * blank page, the resale package (certificate and attachments), and the first page repeated at the
 * end. The fake gateway is told what each part is, under names only this test uses.
 */
export async function mixedBundle(
  request: Parameters<typeof gateway>[0],
  project: string,
): Promise<MixedBundle> {
  const names = {
    acord: freshName("bundle-acord", project),
    form: freshName("bundle-form", project),
    letter: freshName("bundle-letter", project),
    resale: freshName("bundle-resale", project),
  };
  const fixture = buildResalePackage({ ...RESALE_OPTIONS, duplicateInsurance: false });
  const answer = resalePackageAnswer(fixture, { ...RESALE_OPTIONS, duplicateInsurance: false });
  const api = gateway(request);
  const one = (label: string, starts: boolean, kind = "other") => ({
    kind,
    label,
    startsNewDocument: starts,
  });
  await api.script(names.acord, {
    kind: "other",
    fields: {},
    bundle: [
      one("ACORD insurance certificate", true),
      one("ACORD insurance certificate", false),
      one("homeowner directory form", true),
      one("welcome letter", true),
      one("HOA certificate", true, "hoa-statement"),
      ...fixture.pages.slice(1).map(() => one("HOA certificate", false, "hoa-statement")),
    ],
  });
  await api.script(names.form, { kind: "other", fields: {} });
  await api.script(names.letter, { kind: "other", fields: {} });
  await api.script(names.resale, { kind: "hoa-statement", fields: {}, answer });
  const first = ACORD_PAGE([marker(names.acord)], 1);
  const pages = [
    first,
    ACORD_PAGE([], 2),
    [
      marker(names.form),
      "Homeowner Directory Information Form (made up for tests)",
      "Owner name: ______________________",
      "Please return this form to the management office.",
    ],
    [
      marker(names.letter),
      "Welcome to Sample Ridge! (made up for tests)",
      "Dear new neighbour, we are glad you have joined our community.",
    ],
    [],
    ...fixture.pages.map((lines, index) =>
      index === 0 ? [marker(names.resale), ...lines] : lines,
    ),
    [...first],
  ];
  return {
    pdf: await textPdf(pages),
    pageCount: pages.length,
    certificate: { first: 6, last: 5 + fixture.pages.length },
  };
}
