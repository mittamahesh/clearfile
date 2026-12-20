import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { resetDemo } from "./helpers";

// The resale package screen in the demo workspace: the made-up sample package is read through
// recorded answers, so no model is called. The demo is shared in the server's memory, so these tests
// run one at a time on the desktop project and put the morning back first and last.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SCREEN = "/files/file-123-maple/resale";

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The demo workspace is shared: desktop only.");
  await resetDemo(page);
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://localhost:3100" });
  await resetDemo(page);
  await page.close();
});

test("the file page has a door to the resale package, and nothing is read yet", async ({
  page,
}) => {
  await page.goto("/files/file-123-maple");
  await expect(page.getByText("Not read yet").first()).toBeVisible();
  await page.getByRole("link", { name: "Read a resale package" }).click();
  await expect(page).toHaveURL(/\/files\/file-123-maple\/resale$/);
  await expect(page.getByRole("heading", { level: 1, name: "Resale package" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Read the sample package" })).toBeVisible();
  await expectNoViolations(page);
});

test("reading the sample shows the certificate, the insurance, the checklist and the flags", async ({
  page,
}) => {
  await page.goto(SCREEN);
  await page.getByRole("button", { name: "Read the sample package" }).click();
  await expect(page.getByRole("heading", { name: "Check these" })).toBeVisible();

  const table = page.getByRole("table", { name: /Insurance policies/ });
  await expect(table.getByRole("row", { name: /^Property/ })).toContainText("Expired");
  await expect(table.getByRole("row", { name: /^General liability/ })).toContainText("Ends soon");
  await expect(table.getByRole("row", { name: /^Umbrella/ })).toContainText("In force");

  const flags = page.locator('section[aria-labelledby="resale-flags"]');
  await expect(flags.getByText("Payment addresses differ between documents")).toBeVisible();
  await expect(
    flags.getByText(/Verify by phone to a number you already trust/).first(),
  ).toBeVisible();
  await expect(
    flags.getByText(/Ask for the ledger and a figure for the closing date/),
  ).toBeVisible();
  const checklist = page.locator('section[aria-labelledby="resale-checklist"]');
  await expect(checklist.getByText("Not seen in this package")).toHaveCount(2);
  await expect(checklist).not.toContainText(/missing/i);

  // A person corrects a value, with a note, and it is theirs from then on.
  const row = page.locator('[data-fact="cert.regular_assessment_amount"]');
  await expect(row).toContainText("$250.00");
  await row.getByText("Correct this value").click();
  await row.getByLabel("Value").fill("300.00");
  await row.getByLabel("Why are you entering it?").fill("Manager gave the new rate");
  await row.getByRole("button", { name: "Save the value" }).click();
  await expect(row).toContainText("Entered by");
  await expect(row).toContainText("$300.00");
  await expect(row).toContainText("it was $250.00");

  await page.goto("/files/file-123-maple");
  await expect(page.getByRole("link", { name: "Open the resale package" })).toBeVisible();
  await expect(page.getByText(/Entered a value in the resale package/)).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test(`axe, ${scheme}: the resale package after reading the sample`, async ({ page }) => {
      await page.goto(SCREEN);
      await page.getByRole("button", { name: "Read the sample package" }).click();
      await expect(page.getByRole("heading", { name: "Check these" })).toBeVisible();
      await page.getByText("Correct this value").first().click();
      await expectNoViolations(page);
    });
  });
}
