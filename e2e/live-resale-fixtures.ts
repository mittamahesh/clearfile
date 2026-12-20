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
