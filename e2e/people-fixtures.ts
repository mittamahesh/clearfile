import { expect, type Page } from "@playwright/test";

/**
 * A fifth copy of the app (port 3104, see playwright.config.ts): a live workspace on a throwaway
 * Postgres (pglite behind a local socket, e2e/test-database.ts). Sign-in is on, with the same three
 * made-up people as the third copy. People added in the app live in that database.
 */
export const PEOPLE_PORT = 3104;
export const PEOPLE_URL = `http://localhost:${PEOPLE_PORT}`;
/** Where the throwaway Postgres listens. It holds nothing real and answers only on this machine. */
export const E2E_DATABASE_PORT = 54329;
export const E2E_DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${E2E_DATABASE_PORT}/postgres`;

const stamp = Date.now().toString(36);
let counter = 0;
/** A made-up address nobody used before in this run, whichever project (desktop or phone) is running. */
export const freshEmail = (label: string, project: string): string => {
  counter += 1;
  return `${label}-${project}-${stamp}-${counter}@example.test`;
};

export type NewPerson = { name: string; email: string; role: "Processor" | "Closer" | "Manager" };

/** The People section's "Add a person" form. */
export const addForm = (page: Page) => page.getByRole("form", { name: "Add a person" });

/** Adds a person and returns the temporary password the screen shows. */
export async function addPerson(page: Page, person: NewPerson): Promise<string> {
  const form = addForm(page);
  await form.getByLabel("Name").fill(person.name);
  await form.getByLabel("Email").fill(person.email);
  await form.getByLabel("Role").selectOption({ label: person.role });
  await form.getByRole("button", { name: "Add person" }).click();
  const callout = page
    .getByRole("status")
    .filter({ hasText: `Temporary password for ${person.name}` });
  await expect(callout).toBeVisible();
  const password = (await callout.locator("code").textContent()) ?? "";
  expect(password).toMatch(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/);
  return password;
}

/** One row of the people list, found by the person's email. */
export const personRow = (page: Page, email: string) =>
  page.getByTestId("person").filter({ hasText: email });
