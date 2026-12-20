import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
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

/** A made-up contract with a text layer, so it is read as text and never drawn as a picture. */
async function contractPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  for (const [i, text] of [
    "Residential Purchase Contract (made up for tests)",
    "Property address: 27 Willow Court, Round Rock, TX 78664",
    "Buyer: Priya Natarajan and Tomas Whitfield",
    "Seller: Marguerite Oyelaran",
    "Purchase price: $389,500.00",
    "Closing date: January 29, 2027.",
  ].entries()) {
    page.drawText(text, { x: 50, y: 700 - i * 24, size: 12, font });
  }
  return Buffer.from(await doc.save());
}

const NOT_READ_NOTE = "The document is kept, but nothing was read";

async function expectSafeFailure(page: Page, title: string): Promise<void> {
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New file (address to confirm)");
  await expect(page.getByText(NOT_READ_NOTE)).toBeVisible();
  await expect(page.getByText("Nothing could be read from this document.")).toBeVisible();
  // Every value is unknown and the file cannot start until a person settles them.
  await expect(page.getByRole("button", { name: /Property address/ })).toContainText("Unknown");
  await expect(page.getByRole("button", { name: /Purchase price/ })).toContainText("Unknown");
  await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
  await expect(page).toHaveTitle(/Clearfile/);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  // The document is on the file, marked as needing a person, under the name it came with.
  const here = new URL(page.url());
  await page.goto(`${here.origin}/files/${here.searchParams.get("file")}`);
  const row = page.locator('section[aria-labelledby="docs"] li').filter({ hasText: title });
  await expect(row).toContainText("Needs a person");
}

test.describe("reading a contract on a live workspace whose model does not answer", () => {
  test("an uploaded PDF makes a file that waits for a person, with the document kept", async ({
    page,
  }, testInfo) => {
    await page.goto(`${LIVE}/files/new`);
    await page.waitForLoadState("networkidle");
    const name = `willow-${testInfo.project.name}-${Date.now()}.pdf`;
    await page.locator('input[type="file"]:not([multiple])').setInputFiles({
      name,
      mimeType: "application/pdf",
      buffer: await contractPdf(),
    });
    await expectSafeFailure(page, name);
  });

  test("pasted text does the same, and invents no value", async ({ page }) => {
    await page.goto(`${LIVE}/files/new`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: "Paste text" }).click();
    await page
      .getByLabel("Contract text")
      .fill(
        "Residential Purchase Contract (made up for tests)\nProperty address: 5 Alder Row, Cedar Park, TX 78613\nBuyer: Imani Okonkwo-Reyes\nSeller: Dmitri Valcourt\nPurchase price: $275,000.00",
      );
    await page.getByRole("button", { name: "Read it" }).click();
    await expectSafeFailure(page, "Pasted text");
    await expect(page.getByText("5 Alder Row")).toHaveCount(0);
  });

  test("a person can then settle a value, and the file takes it", async ({ page }) => {
    await page.goto(`${LIVE}/files/new`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: "Paste text" }).click();
    await page
      .getByLabel("Contract text")
      .fill(
        "Residential Purchase Contract (made up for tests)\nProperty address: 9 Birchwood Bend\nBuyer: Nia Okafor-Lindqvist",
      );
    await page.getByRole("button", { name: "Read it" }).click();
    await page.getByRole("button", { name: /Property address/ }).click();
    await page.getByLabel(/Why this value/).fill("Typed from the cover sheet");
    await page.getByLabel("Type the value").fill("9 Birchwood Bend, Austin, TX 78702");
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "9 Birchwood Bend, Austin, TX 78702",
    );
  });

  test("Word files and photos are refused in plain words, before anything is sent", async ({
    page,
  }) => {
    await page.goto(`${LIVE}/files/new`);
    await page.waitForLoadState("networkidle");
    await page.locator('input[type="file"]:not([multiple])').setInputFiles({
      name: "deal.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from("not really word"),
    });
    await expect(
      page.getByRole("alert").filter({ hasText: "Word files are not read yet." }),
    ).toBeVisible();
  });

  test("a file over the server's size limit gets the plain message", async ({ page }) => {
    await page.goto(`${LIVE}/files/new`);
    await page.waitForLoadState("networkidle");
    await page.locator('input[type="file"]:not([multiple])').setInputFiles({
      name: "big.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
    });
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "That file is too big for this server. Use a PDF under 4 MB for now." }),
    ).toBeVisible();
  });
});

test("the demo says live AI is off for a real PDF, and keeps the sample", async ({ page }) => {
  await page.goto("/files/new");
  await page.waitForLoadState("networkidle");
  await page.locator('input[type="file"]:not([multiple])').setInputFiles({
    name: "willow.pdf",
    mimeType: "application/pdf",
    buffer: await contractPdf(),
  });
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Live AI is off, so this demo can only read its sample" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try the sample contract" })).toBeVisible();
});
