import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { resetDemo } from "./helpers";

// "Try a sample file" in the demo workspace: one click opens a made-up resale purchase read from
// recorded answers, and its file page shows the flags the sample is made to show. The demo is shared
// in the server's memory, so these tests run one at a time and put the morning back first and last.
// They run on the desktop and the phone project alike.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const LABEL = "Sample file (synthetic)";
const SLUG = "481-juniper-row-exampleton-tx-78999";

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await resetDemo(page);
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://localhost:3100" });
  await resetDemo(page);
  await page.close();
});

async function openSampleFromFiles(page: Page): Promise<void> {
  await page.goto("/files?state=empty");
  await expect(page.getByText("No files yet", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Try a sample file" }).click();
  await page.waitForURL(/\/files\/file-new-/);
}

test("a click on the Files empty state opens a sample file that shows its flags", async ({
  page,
}) => {
  await openSampleFromFiles(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "481 Juniper Row, Exampleton, TX 78999" }),
  ).toBeVisible();
  // Labelled as made up, in the header and in the note with the remove button.
  await expect(page.getByText(LABEL).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove the sample file" })).toBeVisible();

  // A late requirement.
  const requirements = page.locator("main").getByText("HOA payoff and status letter").first();
  await expect(requirements).toBeVisible();
  await expect(page.locator("main")).toContainText(/Overdue since/);

  // The payoff against the estimate, and the changed wire that the money gate holds.
  const open = page.locator('section[aria-labelledby="open-items"]');
  await expect(open).toContainText(
    "Payoff $203,917.46 is $5,517.46 above the $198,400.00 estimate",
  );
  await expect(open).toContainText("Wire instructions differ from the verified ones");
  await expect(open).toContainText("Payment is held until a person calls the number on file");

  // The HOA package was read, and has things to check.
  const resale = page.locator('section[aria-labelledby="resale-door"]');
  await expect(resale).toContainText("Read");
  await expect(resale).toContainText(/\d+ to check/);

  await expectNoViolations(page);
});

test("the HOA flags and the held wire are on their own screens", async ({ page }) => {
  await openSampleFromFiles(page);
  await page.getByRole("link", { name: "Open the resale package" }).click();
  const flags = page.locator('section[aria-labelledby="resale-flags"]');
  await expect(flags.getByText("More than one regular assessment is due and unpaid")).toBeVisible();
  await expect(flags.getByText("Payment addresses differ between documents")).toBeVisible();
  await expect(page.locator("main")).toContainText("$1,800.00 approved for roof repairs");
  await expectNoViolations(page);

  await page.goto(`/money?file=${SLUG}`);
  const main = page.locator("main");
  await expect(main).toContainText("481 Juniper Row");
  await expect(main).toContainText(/account ending 2058 differs from verified account ending 7316/);
  await expectNoViolations(page);
});

test("it is labelled in the list of files, from Settings it opens and is removed in one click", async ({
  page,
}) => {
  await page.goto("/settings");
  const card = page.locator('section[aria-labelledby="sample"]');
  await expect(card.getByRole("button", { name: "Try a sample file" })).toBeVisible();
  await expectNoViolations(page);
  await card.getByRole("button", { name: "Try a sample file" }).click();
  await page.waitForURL(/\/files\/file-new-/);

  await page.goto("/files");
  // The list is a table on a wide screen and cards on a phone: look at the one that is showing.
  await expect(page.getByText(LABEL).locator("visible=true").first()).toBeVisible();
  await expect(
    page.getByText("481 Juniper Row, Exampleton, TX 78999").locator("visible=true").first(),
  ).toBeVisible();
  await expectNoViolations(page);

  await page.goto("/settings");
  await expect(card.getByRole("link", { name: "Open the sample file" })).toBeVisible();
  await card.getByRole("button", { name: "Remove the sample file" }).click();
  await page.waitForURL(/\/files$/);
  await expect(page.getByText(LABEL)).toHaveCount(0);
  await expect(page.getByText("481 Juniper Row")).toHaveCount(0);
  await page.goto("/settings");
  await expect(card.getByRole("button", { name: "Try a sample file" })).toBeVisible();
});

test("pressing it twice gives the same file", async ({ page }) => {
  await openSampleFromFiles(page);
  const first = page.url();
  await page.goto("/settings");
  await page
    .locator('section[aria-labelledby="sample"]')
    .getByRole("link", { name: "Open the sample file" })
    .click();
  await expect(page).toHaveURL(first);
});

test.describe("dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("axe, dark: the sample file page and its Files empty state", async ({ page }) => {
    await page.goto("/files?state=empty");
    await expectNoViolations(page);
    await openSampleFromFiles(page);
    await expect(page.getByText(LABEL).first()).toBeVisible();
    await expectNoViolations(page);
  });
});
