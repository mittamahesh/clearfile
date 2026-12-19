import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { AUTH_PASSWORD, fillLogin, signIn } from "./auth-fixtures";
import { addForm, addPerson, freshEmail, PEOPLE_URL, personRow } from "./people-fixtures";

// A fifth copy of the app (port 3104, see playwright.config.ts): a live workspace on a throwaway
// Postgres, with sign-in on. Everything is made up. Nothing leaves the machine.

test.use({ baseURL: PEOPLE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WRONG = "That email and password did not match.";

/** A fresh browser, as another person on another device. */
async function newSession(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: PEOPLE_URL,
    viewport: { width: 1280, height: 900 },
  });
  return context.newPage();
}

async function signInWith(page: Page, email: string, password: string, next = "/settings") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, email, password);
}

test.describe("people in the app", () => {
  test("a manager adds a person, who signs in; then removes them and their session ends at once", async ({
    page,
    browser,
    context,
  }, testInfo) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const email = freshEmail("ada", testInfo.project.name);
    await signIn(page, "manager", "/settings");
    await expect(
      page.getByRole("heading", { level: 2, name: "People", exact: true }),
    ).toBeVisible();

    // The list says where each person came from, and you are marked.
    const max = personRow(page, "max@example.test");
    await expect(max).toContainText("Set up by admin");
    await expect(max).toContainText("You");
    await expect(max.getByRole("button")).toHaveCount(0);
    await expect(max).toContainText("This is you");
    await expect(personRow(page, "pat@example.test").getByRole("button")).toHaveCount(0);

    // Add a person: the temporary password is on screen once, with a Copy button.
    const password = await addPerson(page, { name: "Ada Example", email, role: "Closer" });
    await page.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByText("Copied to your clipboard.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);
    const added = personRow(page, email);
    await expect(added).toContainText("Added in app");
    await expect(added).toContainText("Closer");
    // Other runs' Adas are in the same list, so the line is matched by this test's own email.
    await expect(
      page
        .getByRole("region", { name: "Recent changes to people" })
        .getByRole("listitem")
        .filter({ hasText: `Ada Example (${email}) was added as closer, added by Max Example` }),
    ).toBeVisible();
    // The form is empty again, and the password goes away with Done.
    await expect(addForm(page).getByLabel("Name")).toHaveValue("");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(password)).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Temporary password for")).toHaveCount(0);
    await expect(page.getByText(password)).toHaveCount(0);

    // The new person signs in on another device with that password, and is not a manager.
    const ada = await newSession(browser);
    await signInWith(ada, email, "not the password");
    await expect(ada.getByText(WRONG)).toBeVisible();
    await signInWith(ada, email, password);
    await expect(ada).toHaveURL(/\/settings$/);
    await expect(
      ada.getByRole("heading", { level: 2, name: "Signed in as Ada Example" }),
    ).toBeVisible();
    await expect(ada.getByRole("heading", { level: 2, name: "Your password" })).toBeVisible();
    await expect(ada.getByRole("heading", { level: 2, name: "People", exact: true })).toHaveCount(
      0,
    );
    await expect(ada.getByRole("heading", { level: 2, name: "Add a person" })).toHaveCount(0);

    // The manager changes the role, then removes them (two steps).
    const row = personRow(page, email);
    await row
      .getByRole("form", { name: "Change role for Ada Example" })
      .getByLabel("Role", { exact: true })
      .selectOption({ label: "Processor" });
    await row.getByRole("button", { name: "Save role for Ada Example" }).click();
    await expect(page.getByText("Ada Example is now a processor.")).toBeVisible();
    await expect(row).toContainText("Processor");
    await row.getByRole("button", { name: "Remove Ada Example" }).click();
    await expect(row.getByText(/signed out right away/)).toBeVisible();
    await row.getByRole("button", { name: "Keep" }).click();
    await expect(personRow(page, email)).toBeVisible();
    await row.getByRole("button", { name: "Remove Ada Example" }).click();
    await row.getByRole("button", { name: "Yes, remove" }).click();
    await expect(page.getByText("Ada Example was removed. They are signed out now.")).toBeVisible();
    await expect(personRow(page, email)).toHaveCount(0);

    // Her session, still open on the other device, is worth nothing on the very next request.
    await ada.reload();
    await expect(ada).toHaveURL(/\/login\?next=%2Fsettings$/);
    await signInWith(ada, email, password);
    await expect(ada.getByText(WRONG)).toBeVisible();
    await ada.context().close();
  });

  test("keeps a manager from removing themselves or the people the administrator set up", async ({
    page,
  }, testInfo) => {
    await signIn(page, "manager", "/settings");
    for (const email of ["max@example.test", "pat@example.test", "cleo@example.test"]) {
      await expect(personRow(page, email).getByRole("button")).toHaveCount(0);
    }
    await expect(personRow(page, "pat@example.test")).toContainText(
      "Set up by your administrator. Change it in the server settings.",
    );
    // Adding an address the administrator set up, or one already here, is refused in plain words.
    const form = addForm(page);
    await form.getByLabel("Name").fill("Pat Again");
    await form.getByLabel("Email").fill("PAT@example.test");
    await form.getByRole("button", { name: "Add person" }).click();
    await expect(form.getByRole("alert")).toContainText("set up by your administrator");
    await expect(form.getByLabel("Name")).toHaveValue("Pat Again");

    const email = freshEmail("bo", testInfo.project.name);
    await addPerson(page, { name: "Bo Example", email, role: "Processor" });
    await form.getByLabel("Name").fill("Bo Again");
    await form.getByLabel("Email").fill(email.toUpperCase());
    await form.getByRole("button", { name: "Add person" }).click();
    await expect(form.getByRole("alert")).toContainText("Someone with that email is already here.");
    await personRow(page, email).getByRole("button", { name: "Remove Bo Example" }).click();
    await personRow(page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(page, email)).toHaveCount(0);
  });

  test("refuses a person who is not a manager on the server, even with a manager's own request replayed", async ({
    page,
    browser,
  }, testInfo) => {
    // Record the request the add form sends, as a manager.
    const sent: Array<{ url: string; headers: Record<string, string>; body: Buffer }> = [];
    page.on("request", (request) => {
      const body = request.postDataBuffer();
      if (request.method() === "POST" && body !== null && request.headers()["next-action"]) {
        sent.push({ url: request.url(), headers: request.headers(), body });
      }
    });
    await signIn(page, "manager", "/settings");
    const email = freshEmail("cy", testInfo.project.name);
    await addPerson(page, { name: "Cy Example", email, role: "Processor" });
    const add = sent.at(-1);
    if (add === undefined) throw new Error("the add request was not seen");
    await personRow(page, email).getByRole("button", { name: "Remove Cy Example" }).click();
    await personRow(page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(page, email)).toHaveCount(0);

    // Pat is a processor. The same request, from Pat's session, is refused and adds nobody.
    const pat = await newSession(browser);
    await signInWith(pat, "pat@example.test", AUTH_PASSWORD);
    await expect(pat).toHaveURL(/\/settings$/);
    await expect(pat.getByRole("heading", { level: 2, name: "Your password" })).toBeVisible();
    await expect(pat.getByRole("heading", { level: 2, name: "People", exact: true })).toHaveCount(
      0,
    );
    const replay = await pat.context().request.post(add.url, {
      headers: {
        "content-type": add.headers["content-type"] ?? "",
        accept: "text/x-component",
        "next-action": add.headers["next-action"] ?? "",
      },
      data: add.body,
    });
    expect(await replay.text()).toContain("Only a manager can add, remove or change people.");
    await page.reload();
    await expect(personRow(page, email)).toHaveCount(0);
    await pat.context().close();
  });

  test("lets a person added in the app change their own password, which signs out their other devices", async ({
    page,
    browser,
  }, testInfo) => {
    const email = freshEmail("di", testInfo.project.name);
    await signIn(page, "manager", "/settings");
    const password = await addPerson(page, { name: "Di Example", email, role: "Closer" });

    const here = await newSession(browser);
    const there = await newSession(browser);
    await signInWith(here, email, password);
    await expect(here).toHaveURL(/\/settings$/);
    await signInWith(there, email, password);
    await expect(there).toHaveURL(/\/settings$/);
    const form = here.getByRole("form", { name: "Change your password" });
    await form.getByLabel("Current password").fill("not my password at all");
    await form.getByLabel("New password", { exact: true }).fill("a brand new password");
    await form.getByLabel("New password again").fill("a brand new password");
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByRole("alert")).toHaveText("Your current password is not right.");

    await form.getByLabel("Current password").fill(password);
    await form.getByLabel("New password", { exact: true }).fill("too short");
    await form.getByLabel("New password again").fill("too short");
    await form.getByRole("button", { name: "Change password" }).click();
    // The browser's own check (minLength) stops a short password before it is sent.
    await expect(form.getByLabel("New password", { exact: true })).toHaveJSProperty(
      "validity.tooShort",
      true,
    );

    await form.getByLabel("Current password").fill(password);
    await form.getByLabel("New password", { exact: true }).fill("a brand new password");
    await form.getByLabel("New password again").fill("a brand new password");
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(here.getByText("Your password is changed.")).toBeVisible();
    await here.reload();
    await expect(here.getByRole("heading", { level: 2, name: "Your password" })).toBeVisible();

    await there.reload();
    await expect(there).toHaveURL(/\/login/);
    await signInWith(there, email, password);
    await expect(there.getByText(WRONG)).toBeVisible();
    await signInWith(there, email, "a brand new password");
    await expect(there).toHaveURL(/\/settings$/);
    await here.context().close();
    await there.context().close();
  });

  test("tells a person set up by the administrator that their password is the administrator's", async ({
    page,
  }) => {
    await signIn(page, "processor", "/settings");
    await expect(page.getByText("Your password is set by your administrator.")).toBeVisible();
    await expect(page.getByRole("form", { name: "Change your password" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "People", exact: true })).toHaveCount(
      0,
    );
  });

  test("has no accessibility violations and fits the screen, with the temporary password showing", async ({
    page,
  }, testInfo) => {
    await signIn(page, "manager", "/settings");
    const email = freshEmail("ed", testInfo.project.name);
    await addPerson(page, { name: "Ed Example", email, role: "Closer" });
    await personRow(page, email).getByRole("button", { name: "Remove Ed Example" }).click();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await personRow(page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(page, email)).toHaveCount(0);
  });
});
