import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { gateway } from "./gateway-fixtures";
import { BASE_URL, personSession } from "./live-money-fixtures";

// "Try a sample file" in a live workspace (port 3104: a saved office, sign-in on, AI on through the
// scripted gateway). The sample is read from recorded answers, so the gateway must not be asked for
// anything, and the file shows the same flags the demo shows. Everything is made up.

test.use({ baseURL: BASE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const LABEL = "Sample file (synthetic)";

test("a click opens the sample with its flags and asks the AI for nothing, and one click removes it", async ({
  browser,
  request,
}, testInfo) => {
  const { page, context } = await personSession(browser, testInfo, "processor", "/settings");
  try {
    const before = (await gateway(request).calls()).length;
    const card = page.locator('section[aria-labelledby="sample"]');
    await expect(page.getByText("AI mode: live").first()).toBeVisible();
    await card.getByRole("button", { name: "Try a sample file" }).click();
    await page.waitForURL(/\/files\/file-new-/);

    await expect(
      page.getByRole("heading", { level: 1, name: "481 Juniper Row, Exampleton, TX 78999" }),
    ).toBeVisible();
    await expect(page.getByText(LABEL).first()).toBeVisible();
    const open = page.locator('section[aria-labelledby="open-items"]');
    await expect(open).toContainText("above the $198,400.00 estimate");
    await expect(open).toContainText("Wire instructions differ from the verified ones");
    await expect(page.locator("main")).toContainText(
      /Overdue since .*HOA payoff and status letter/,
    );
    await expect(page.locator('section[aria-labelledby="resale-door"]')).toContainText(
      /\d+ to check/,
    );
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    await page.getByRole("link", { name: "Open the resale package" }).click();
    const flags = page.locator('section[aria-labelledby="resale-flags"]');
    await expect(flags).toContainText("More than one regular assessment is due and unpaid");
    await expect(flags).toContainText("Payment addresses differ between documents");

    // The gateway was never asked: not to read a document, not to check its kind, not for a package.
    expect((await gateway(request).calls()).length).toBe(before);
  } finally {
    // Always leave the shared office as it was found.
    await page.goto("/settings");
    const remove = page.getByRole("button", { name: "Remove the sample file" });
    if ((await remove.count()) > 0) await remove.click();
    await context.close();
  }
});

test("it is saved with the office, pressing it again gives the same file, and removing it leaves no trace", async ({
  browser,
}, testInfo) => {
  const { page, context } = await personSession(browser, testInfo, "closer", "/settings");
  try {
    const card = page.locator('section[aria-labelledby="sample"]');
    await card.getByRole("button", { name: "Try a sample file" }).click();
    await page.waitForURL(/\/files\/file-new-/);
    const url = page.url();
    await page.reload();
    await expect(page.getByText(LABEL).first()).toBeVisible();

    await page.goto("/settings");
    await card.getByRole("link", { name: "Open the sample file" }).click();
    await expect(page).toHaveURL(url);

    await page.goto("/settings");
    await card.getByRole("button", { name: "Remove the sample file" }).click();
    await page.waitForURL(/\/files$/);
    await expect(page.getByText(LABEL)).toHaveCount(0);
    await page.goto(url);
    await expect(page.getByText(LABEL)).toHaveCount(0);
    await expect(page.getByText("We cannot find that file")).toBeVisible();
  } finally {
    await page.goto("/settings");
    const remove = page.getByRole("button", { name: "Remove the sample file" });
    if ((await remove.count()) > 0) await remove.click();
    await context.close();
  }
});
