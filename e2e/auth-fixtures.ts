import { expect, type Page } from "@playwright/test";

/** The port of the copy of the app that has sign-in on (see playwright.config.ts). */
export const AUTH_PORT = 3102;
export const AUTH_URL = `http://localhost:${AUTH_PORT}`;

/** A throwaway password for made-up test people. It protects nothing. */
export const AUTH_PASSWORD = "synthetic e2e password 1";

export const AUTH_PEOPLE = [
  { email: "pat@example.test", name: "Pat Example", role: "processor" },
  { email: "cleo@example.test", name: "Cleo Example", role: "closer" },
  { email: "max@example.test", name: "Max Example", role: "manager" },
] as const;

export type AuthPerson = (typeof AUTH_PEOPLE)[number]["role"];

export const emailOf = (role: AuthPerson): string =>
  AUTH_PEOPLE.find((person) => person.role === role)?.email ?? "";

/** Fills in the sign-in form and submits it. */
export async function fillLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in as one of the made-up people and waits for the page they land on. */
export async function signIn(page: Page, role: AuthPerson, next = "/"): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, emailOf(role), AUTH_PASSWORD);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
}
