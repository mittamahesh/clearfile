import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  CLOSING_DATE,
  freshAddress,
  NAMES,
  personSession,
  typeAFile,
} from "./live-money-fixtures";

// The contacts of a file in a live workspace: nothing else saves them, so a person types them in.
// Everything is made up. Nothing is sent: a contact only addresses a draft.

test.use({ baseURL: BASE_URL });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.describe("contacts on a file", () => {
  test("a processor adds a contact, it says who entered it, a bad address is explained, and it is kept", async ({
    browser,
  }, testInfo) => {
    const address = freshAddress("Maple", testInfo);
    const pat = await personSession(browser, testInfo, "processor", "/files/new");
    const fileId = await typeAFile(pat.page, { address, closingDate: CLOSING_DATE });
    await pat.page.goto(`/files/${fileId}`);
    const card = pat.page.getByRole("region", { name: "Contacts" });
    await expect(card.getByText("No contacts yet.")).toBeVisible();
    const form = card.getByRole("form", { name: "Add or change a contact" });

    await form.getByLabel("Who is this?").selectOption("hoa");
    await form.getByLabel("Name").fill("Hana Example");
    await form.getByLabel("Email address").fill("not an address");
    await form.getByRole("button", { name: "Save the contact" }).click();
    await expect(card.getByText("Enter one email address, like name@example.com.")).toBeVisible();
    await expect(card.getByText("No contacts yet.")).toBeVisible();

    await form.getByLabel("Email address").fill("hana@hoa.example.com");
    await form.getByRole("button", { name: "Save the contact" }).click();
    await expect(
      pat.page.getByRole("status").filter({ hasText: "Saved. HOA manager is on the file." }),
    ).toBeVisible();
    await expect(card.getByText("Hana Example · hana@hoa.example.com")).toBeVisible();
    await expect(card.getByText(`Entered by ${NAMES.processor} on`)).toBeVisible();
    await expect(form.getByLabel("Name")).toHaveValue("");

    // It is on the file's trail with who entered it, and it is still there on a fresh page.
    await pat.page.reload();
    await expect(card.getByText("Hana Example · hana@hoa.example.com")).toBeVisible();
    const activity = pat.page.getByRole("region", { name: "Activity" });
    await expect(
      activity.getByRole("listitem").filter({ hasText: NAMES.processor }).filter({
        hasText: "Contact: HOA manager: Hana Example <hana@hoa.example.com> (entered by",
      }),
    ).toHaveCount(1);
    const results = await new AxeBuilder({ page: pat.page }).withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    if (testInfo.project.name === "phone") {
      expect(
        await pat.page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
      for (const control of await form.locator("input:not([type=hidden]), select, button").all()) {
        expect((await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    }
    await pat.context.close();
  });
});
