import { expect, type Page } from "@playwright/test";
import { LENDER_PHONE, ROUTING_OK } from "./live-money-fixtures";

/**
 * Helpers for e2e/live-payoff-*.spec.ts: the "Payoff and payment details" section of a file in a
 * live workspace, driven through the screen like a person would. Everything here is made up. These
 * replace `seedRelease` (e2e/live-money-fixtures.ts), which wrote the same details straight into
 * the saved workspace because no screen could.
 */

export const LENDER = "Harbor Example Servicing";
export const SOURCE = "The lender's website";
/** A made-up account number. Only its last four digits may ever be kept or shown. */
export const ACCOUNT = "000123454417";
export const ACCOUNT_CHANGED = "000999908888";
export const BANK = "First Example Bank";

export const payoffSection = (page: Page) =>
  page.getByRole("region", { name: "Payoff and payment details" });

export async function openFile(page: Page, fileId: string): Promise<void> {
  await page.goto(`/files/${fileId}`);
  await expect(payoffSection(page)).toBeVisible();
}

export async function addLender(page: Page, phone = LENDER_PHONE): Promise<void> {
  const form = payoffSection(page).getByRole("form", { name: "Payoff lender" });
  await form.getByLabel("Payoff lender's name").fill(LENDER);
  await form.getByLabel("Lender's phone number on file").fill(phone);
  await form.getByLabel("Where you got this number").fill(SOURCE);
  await form.getByRole("button", { name: /payoff lender$/ }).click();
}

export async function typeInstructions(
  page: Page,
  over: { routing?: string; account?: string; phone?: string } = {},
): Promise<void> {
  const form = payoffSection(page).getByRole("form", { name: "Payment instructions" });
  await form.getByLabel("Beneficiary (who is paid)").fill(LENDER);
  await form.getByLabel("Bank name (optional)").fill(BANK);
  await form.getByLabel("Routing number").fill(over.routing ?? ROUTING_OK);
  await form.getByLabel("Account number").fill(over.account ?? ACCOUNT);
  await form.getByLabel(/Phone number shown on the instructions/).fill(over.phone ?? "");
  await form.getByRole("button", { name: /the instructions$/ }).click();
}

export async function typeAmount(page: Page, amount: string): Promise<void> {
  const form = payoffSection(page).getByRole("form", { name: "Payoff amount" });
  await form.getByLabel(/Payoff amount you expect/).fill(amount);
  await form.getByRole("button", { name: "Save the amount" }).click();
}

/** The toast at the bottom of the screen. */
export const toast = (page: Page, text: string | RegExp) =>
  page.getByRole("status").filter({ hasText: text });
