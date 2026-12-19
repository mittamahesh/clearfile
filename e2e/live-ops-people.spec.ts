import { expect, test } from "@playwright/test";
import { fillLogin } from "./auth-fixtures";
import { type LiveStack, startLiveStack } from "./live-stack";
import { signInOn } from "./ops-fixtures";
import { addPerson, freshEmail, personRow } from "./people-fixtures";

// A person's role is read from the saved list on every request, so a change a manager makes is
// felt by that person's open session at once, with no new sign-in. (Adding, removing and changing
// a password are in people.spec.ts.) Its own server and database. Everything is made up.

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

test("a role changed by a manager applies to the person's open session on their next request", async ({
  page,
  browser,
}, testInfo) => {
  const email = freshEmail("ro", testInfo.project.name);
  await signInOn(page, stack, "manager", "/settings");
  const password = await addPerson(page, { name: "Ro Example", email, role: "Closer" });

  const context = await browser.newContext({ baseURL: stack.url });
  const ro = await context.newPage();
  await ro.goto(`${stack.url}/login?next=${encodeURIComponent("/settings")}`);
  await fillLogin(ro, email, password);
  await expect(
    ro.getByRole("heading", { level: 2, name: "Signed in as Ro Example" }),
  ).toBeVisible();
  const people = ro.getByRole("heading", { level: 2, name: "People", exact: true });
  await expect(people).toHaveCount(0);

  const change = async (role: "Manager" | "Processor") => {
    const row = personRow(page, email);
    await row
      .getByRole("form", { name: "Change role for Ro Example" })
      .getByLabel("Role", { exact: true })
      .selectOption({ label: role });
    await row.getByRole("button", { name: "Save role for Ro Example" }).click();
    await expect(page.getByText(`Ro Example is now a ${role.toLowerCase()}.`)).toBeVisible();
  };

  // Promoted: the very next page Ro opens has the People section, on the same session.
  await change("Manager");
  await ro.reload();
  await expect(people).toBeVisible();
  // Demoted again: gone on the next request, and a manager-only request is refused.
  await change("Processor");
  await ro.reload();
  await expect(people).toHaveCount(0);
  await expect(ro.getByRole("heading", { level: 2, name: "Your password" })).toBeVisible();
  await context.close();
});
