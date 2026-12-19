import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { AUTH_PASSWORD, type AuthPerson, emailOf, fillLogin } from "./auth-fixtures";
import type { LiveStack } from "./live-stack";

/** Shared steps for the live-workspace checks around a file (e2e/ops-*.spec.ts). All made up. */

export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Signs in as one of the three made-up people on this stack and waits for the page after. */
export async function signInOn(
  page: Page,
  stack: LiveStack,
  role: AuthPerson,
  next = "/",
): Promise<void> {
  await page.goto(`${stack.url}/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, emailOf(role), AUTH_PASSWORD);
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export type NewDeal = {
  address: string;
  buyer?: string;
  seller?: string;
  price?: string;
  closingDate?: string;
};

/** Opens a file with "Type the details" (no AI) and returns its id. */
export async function typeFile(page: Page, stack: LiveStack, deal: NewDeal): Promise<string> {
  await page.goto(`${stack.url}/files/new`);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(deal.address);
  await page.getByLabel("Buyer").fill(deal.buyer ?? "");
  await page.getByLabel("Seller").fill(deal.seller ?? "");
  await page.getByLabel("Purchase price in whole dollars").fill(deal.price ?? "");
  await page.getByLabel("Closing date").fill(deal.closingDate ?? "");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  return new URL(page.url()).searchParams.get("file") ?? "";
}

/** Starts a typed file (builds its checklist) and waits for the file page. */
export async function startTypedFile(page: Page, fileId: string): Promise<void> {
  await page.getByRole("button", { name: "Start the file" }).click();
  await expect(page).toHaveURL(new RegExp(`/files/${fileId}$`));
  await expect(page.getByRole("heading", { level: 2, name: "Requirements" })).toBeVisible();
}

/** The day `days` from the calendar day it is in `zone`, as YYYY-MM-DD. */
export function dayIn(zone: string, days = 0, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  const [y = 1970, m = 1, d = 1] = parts.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Axe violations as short strings, for `expect(...).toEqual([])`. */
export async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
}

/** How many pixels the page is wider than the window. Zero or less is a page that fits. */
export const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** "Jan 1" for 2027-01-01: the short date the screens use. */
export const shortDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
