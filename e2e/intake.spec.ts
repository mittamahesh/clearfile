import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { resetDemo } from "./helpers";

// New file: the demo and the live workspace say different things, and "Type the details" makes a
// file with no AI at all. Everything typed here is made up.

const LIVE = "http://localhost:3101";
const LIVE_NOTE =
  "The assistant reads your contract with AI. Every value comes with its quote and page, and anything it is not sure of is left for you.";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function openTypeTab(page: Page, base = ""): Promise<void> {
  await page.goto(`${base}/files/new`);
  // The tabs and the form are attached when the page's scripts load.
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Type the details" }).click();
  await expect(page.getByLabel("Property address (required)")).toBeVisible();
}

async function fill(page: Page, values: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label).fill(value);
}

test.describe("demo and live", () => {
  test("the demo offers the sample contract and says it is a demo", async ({ page }) => {
    await page.goto("/files/new");
    await expect(page.getByRole("button", { name: "Try the sample contract" })).toBeVisible();
    await expect(page.getByText(/^Demo mode:/)).toBeVisible();
  });

  test("a live workspace has no sample and no mention of a demo", async ({ page }) => {
    await page.goto(`${LIVE}/files/new`);
    await expect(page.getByText(LIVE_NOTE)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try the sample contract" })).toHaveCount(0);
    await expect(page.getByText(/demo/i)).toHaveCount(0);
  });
});

test.describe("Type the details", () => {
  test("makes a file that shows in Files, opens, and can be started", async ({
    page,
  }, testInfo) => {
    const address = `27 Willow Court (${testInfo.project.name})`;
    await openTypeTab(page);
    await fill(page, {
      "Property address (required)": address,
      Buyer: "Priya Natarajan",
      Seller: "Tomas Brandvold",
      "Purchase price in whole dollars": "425000",
      "Closing date": "2027-02-12",
    });
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await expect(page.getByText("Stage 1 of 8: intake")).toBeVisible();

    await page.goto("/files");
    await page.getByRole("link", { name: address }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await expect(page.getByText(/Buyer Priya Natarajan · Seller Tomas Brandvold/)).toBeVisible();

    await page.getByRole("link", { name: "Finish and start this file" }).click();
    await page.getByRole("button", { name: "Start the file" }).click();
    await expect(page).toHaveURL(/\/files\/file-new-[^/?]+$/);
    await expect(page.getByText("No checklist yet")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await resetDemo(page);
  });

  test("says what is wrong in plain words and keeps what was typed", async ({ page }) => {
    await openTypeTab(page);
    await fill(page, { Buyer: "Priya Natarajan", "Purchase price in whole dollars": "425000.50" });
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page.getByText("Enter the property address.")).toBeVisible();
    await expect(page.getByText("Enter the price in whole dollars, like 425000.")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Check the details marked" }),
    ).toBeVisible();
    await expect(page.getByLabel("Buyer")).toHaveValue("Priya Natarajan");
    await expect(page).toHaveURL(/\/files\/new$/);
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("works on a live workspace too, with no AI needed", async ({ page }, testInfo) => {
    const address = `5 Alder Row (${testInfo.project.name}, ${Date.now()})`;
    await openTypeTab(page, LIVE);
    await fill(page, { "Property address (required)": address });
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await expect(
      page.getByText(
        "To start the file, add the buyer's name, the seller's name, and the closing date. Nothing is guessed for you.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Start the file" })).toBeDisabled();
  });
});
