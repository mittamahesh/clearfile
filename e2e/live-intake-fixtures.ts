import { expect, type Page } from "@playwright/test";
import { signIn } from "./auth-fixtures";
import { type ContractLines, contractLines } from "./pdf-fixtures";
import { PEOPLE_URL } from "./people-fixtures";

/**
 * Helpers for the live-workspace intake checks (port 3104: a saved office, sign-in on, AI read
 * through the scripted gateway). Everything typed or uploaded here is made up.
 */
export const LIVE_URL = PEOPLE_URL;

const stamp = Date.now().toString(36);
let counter = 0;
/** A made-up street nobody used before in this run, whichever project is running. */
export const freshStreet = (label: string, project: string): string => {
  counter += 1;
  return `${100 + counter} ${label} ${project} ${stamp} Court`;
};

/** A contract nobody used before, in the layout the scripted gateway reads. */
export function freshContract(
  label: string,
  project: string,
  extra: Partial<ContractLines> = {},
): ContractLines & { street: string } {
  const street = freshStreet(label, project);
  return {
    street,
    address: `${street}, Round Rock, TX 78664`,
    buyer: "Priya Natarajan",
    seller: "Marguerite Oyelaran",
    price: "$389,500.00",
    earnest: "$5,000.00",
    contractDate: "December 1, 2026",
    closing: "January 29, 2027",
    ...extra,
  };
}

export const contractText = (c: ContractLines, extra: string[] = []): string =>
  contractLines(c, extra).join("\n");

/** Signs in as one of the made-up people on the live workspace. */
export async function liveSignIn(
  page: Page,
  role: "processor" | "closer" | "manager" = "processor",
  next = "/files/new",
): Promise<void> {
  await signIn(page, role, next);
}

/** The New file page, with its scripts loaded (the tabs and the form attach after that). */
export async function openNewFile(page: Page): Promise<void> {
  await page.goto("/files/new");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("tab", { name: "Paste text" })).toBeVisible();
}

/** Pastes text on New file and reads it. */
export async function pasteAndRead(page: Page, text: string): Promise<void> {
  await openNewFile(page);
  await page.getByRole("tab", { name: "Paste text" }).click();
  await page.getByLabel("Contract text").fill(text);
  await page.getByRole("button", { name: "Read it" }).click();
}

/** Chooses a file on New file; the read starts on its own. */
export async function chooseFile(
  page: Page,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await openNewFile(page);
  await page.locator('input[type="file"]').setInputFiles(file);
}
