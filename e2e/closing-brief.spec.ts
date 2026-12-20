import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { resetDemo } from "./helpers";

// The closing brief at the top of a file page, and the same headline on Today and in Files. The
// sample file (made up, read from recorded answers) has every flag the brief must show, so it is
// the fixture. The demo is shared in the server's memory: tests run one at a time and put the
// morning back first and last. They run on the desktop and the phone project alike.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const HEADLINE = "Not ready: 6 things to fix";

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

async function openSample(page: Page): Promise<void> {
  await page.goto("/files?state=empty");
  await page.getByRole("button", { name: "Try a sample file" }).click();
  await page.waitForURL(/\/files\/file-new-/);
}

const row = (page: Page, gate: string) => page.locator(`[data-gate="${gate}"]`);

test.beforeEach(async ({ page }) => {
  await resetDemo(page);
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://localhost:3100" });
  await resetDemo(page);
  await page.close();
});

async function expectSampleBrief(page: Page): Promise<void> {
  await expect(page.getByTestId("brief-headline")).toHaveText(HEADLINE);
  // The brief is first on the page, before the stages and the cards.
  const order = await page.locator("main").evaluate((main) => {
    const brief = main.querySelector("#brief");
    const stages = main.querySelector('[aria-label="File stages"]');
    return brief !== null && stages !== null
      ? Boolean(brief.compareDocumentPosition(stages) & Node.DOCUMENT_POSITION_FOLLOWING)
      : false;
  });
  expect(order).toBe(true);

  // Payoff: read against the order's estimate, per diem and good-through date, held for the wire.
  const payoff = row(page, "payoff");
  await expect(payoff).toContainText("Held: needs you");
  await expect(payoff).toContainText("$203,917.46 (per diem $36.06, good through Dec 28)");
  await expect(payoff).toContainText("$5,517.46 above the $198,400.00");
  await expect(payoff.getByRole("link", { name: /Page 1: “Total payoff amount/ })).toBeVisible();

  // The changed wire: held, with the phone step.
  const wire = row(page, "wire");
  await expect(wire).toContainText("account ending 2058");
  await expect(wire).toContainText("ends in 7316");
  await expect(wire.getByRole("link", { name: /Phone the lender at/ })).toHaveAttribute(
    "href",
    /\/money\?file=481-juniper-row/,
  );

  // HOA: balance against one assessment, special assessment, fees, differing payees, late letter.
  const hoa = row(page, "hoa");
  await expect(hoa).toContainText("$1,250.00 is due and unpaid, against one regular assessment");
  await expect(hoa).toContainText("$1,800.00 approved for roof repairs");
  await expect(hoa).toContainText("Transfer and other fees total $375.00");
  await expect(hoa).toContainText("Payment addresses differ between documents. Verify by phone");
  await expect(hoa).toContainText("Manager names differ between documents. Verify by phone");
  await expect(hoa).toContainText(/overdue since/);

  await expect(row(page, "title")).toContainText("1 requirement and 1 exception");
  await expect(row(page, "liens")).toHaveAttribute("data-state", "clear");
  await expect(row(page, "contract")).toHaveAttribute("data-state", "clear");
  // Unknown stays "not seen yet", never clear.
  await expect(row(page, "clock")).toHaveAttribute("data-state", "not-seen");
  await expect(row(page, "clock")).toContainText("Not seen yet");

  // Do next: at most three, the held wire first.
  const steps = page.locator("[data-step]");
  await expect(steps).toHaveCount(3);
  await expect(steps.first()).toContainText("Phone the lender at 555-010-0188");
}

test("the sample file's brief shows every flag with the right state", async ({ page }) => {
  await openSample(page);
  await expectSampleBrief(page);
  await expectNoViolations(page);
});

test("the same headline is on Today and in the Files list, and the rest is still below", async ({
  page,
}) => {
  await openSample(page);
  // Nothing was removed: the documents, follow-ups and activity are still on the page.
  await expect(page.getByRole("heading", { name: "Everything on this file" })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="docs"]')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="open-items"]')).toBeVisible();

  await page.goto("/files");
  const list = page.getByText(HEADLINE).locator("visible=true").first();
  await expect(list).toBeVisible();
  await expect(
    page
      .getByText(/The wire changed: account ending 2058/)
      .locator("visible=true")
      .first(),
  ).toBeVisible();
  await expectNoViolations(page);

  await page.goto("/");
  await expect(page.getByText(HEADLINE).first()).toBeVisible();
  await expectNoViolations(page);
});

test("a fresh typed file says what is missing, never ready", async ({ page }, testInfo) => {
  const address = `27 Willow Court (brief ${testInfo.project.name})`;
  await page.goto("/files/new");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(address);
  await page.getByLabel("Buyer").fill("Priya Natarajan");
  await page.getByLabel("Seller").fill("Tomas Brandvold");
  await page.getByLabel("Purchase price in whole dollars").fill("425000");
  await page.getByLabel("Closing date").fill("2027-02-12");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
  await page.goto("/files");
  await page.getByRole("link", { name: address }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
  const headline = page.getByTestId("brief-headline");
  await expect(headline).toContainText("Not ready");
  await expect(headline).not.toContainText("Ready to close");
  await expect(row(page, "contract")).toContainText("No purchase contract has been read");
  await expect(row(page, "checklist")).toContainText("built when the file starts");
  await expect(page.locator('[data-state="clear"]')).toHaveCount(0);
  await expectNoViolations(page);
});

test.describe("dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("axe, dark: the brief on the sample file, in Files and on Today", async ({ page }) => {
    await openSample(page);
    await expect(page.getByTestId("brief-headline")).toHaveText(HEADLINE);
    await expectNoViolations(page);
    await page.goto("/files");
    await expectNoViolations(page);
    await page.goto("/");
    await expectNoViolations(page);
  });
});
