import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Uploading a real PDF. The server here runs on recorded answers (live AI is off), so nothing is
// read and nothing is stored. The PDF below is made up in the test; no real document is used.

const FILE = "/files/file-123-maple";
const LIVE_OFF = "Live AI is off, so this demo can only read its sample documents.";

/** A PDF whose only page has a box and no text, like a scan. */
async function scanLikePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawRectangle({ x: 50, y: 600, width: 200, height: 80 });
  return Buffer.from(await doc.save());
}

async function syntheticPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  for (const [i, text] of [
    "Synthetic county tax bill, made up for tests",
    "Parcel number: TEST-0001-0002",
    "Total tax due: $1,234.00",
  ].entries()) {
    page.drawText(text, { x: 50, y: 700 - i * 24, size: 12, font });
  }
  return Buffer.from(await doc.save());
}

type Choice = { name: string; mimeType: string; buffer: Buffer };

async function choose(page: Page, file: Choice) {
  await page.goto(FILE);
  // The change handler is attached when the page's scripts load; a slow machine needs the wait.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("PDF file").setInputFiles(file);
  await page.getByLabel("What kind of document is it?").selectOption("tax-bill");
}

test("the upload control is labelled and offers the seven document kinds", async ({ page }) => {
  await page.goto(FILE);
  await expect(page.getByRole("heading", { name: "Upload a PDF" })).toBeVisible();
  await expect(page.getByText("PDF files only, up to 25 MB and 60 pages.")).toBeVisible();
  const kinds = await page
    .getByLabel("What kind of document is it?")
    .locator("option:not([disabled])")
    .allTextContents();
  expect(kinds).toEqual([
    "Payoff letter",
    "Title commitment",
    "Wire instructions",
    "HOA statement",
    "Tax bill",
    "Recording fees",
    "Purchase contract",
  ]);
  // The privacy notice is for live mode only.
  await expect(page.getByText(/sent to an outside AI service/)).toHaveCount(0);
});

test("a PDF in the recorded demo says live AI is off and stores nothing", async ({ page }) => {
  await choose(page, {
    name: "bill.pdf",
    mimeType: "application/pdf",
    buffer: await syntheticPdf(),
  });
  await page.getByRole("button", { name: "Upload and read" }).click();
  const alert = page.getByRole("alert").filter({ hasText: LIVE_OFF });
  await expect(alert).toBeVisible();
  await expect(page.getByText("bill.pdf")).toHaveCount(0);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("a file that is not a PDF is refused by what it holds, not by its name", async ({ page }) => {
  await choose(page, {
    name: "bill.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("This is plain text with a PDF name."),
  });
  await page.getByRole("button", { name: "Upload and read" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Only PDF files can be uploaded." }),
  ).toBeVisible();
});

test("it can be used from the keyboard alone", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "Keyboard use is checked on desktop.");
  await page.goto(FILE);
  await page.waitForLoadState("networkidle");
  const file = page.getByLabel("PDF file");
  await file.focus();
  await expect(file).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("What kind of document is it?")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Upload and read" })).toBeFocused();
});

test("a file over 25 MB is stopped in the browser with a plain alert", async ({ page }) => {
  await choose(page, {
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "This file is over 25 MB, which is the limit." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and read" })).toBeDisabled();
});

// The same screen on a server with live AI switched on. Only scans are uploaded here, so no model
// is ever called. This also proves the PDF reader runs inside `next start`.
test.describe("live mode", () => {
  const LIVE = "http://localhost:3101";
  const SCAN =
    "This PDF has pages with no readable text (a scan). It cannot be read automatically yet.";

  test("shows the privacy notice and hands a scan to a person without calling a model", async ({
    page,
  }, testInfo) => {
    // Each run adds a document to that server's memory, so every run gives its own file name.
    const name = `scan-${testInfo.project.name}-${Date.now()}.pdf`;
    await page.goto(`${LIVE}${FILE}`);
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText(
        "In live mode the text of this file is sent to an outside AI service to be read.",
      ),
    ).toBeVisible();
    await page.getByLabel("PDF file").setInputFiles({
      name,
      mimeType: "application/pdf",
      buffer: await scanLikePdf(),
    });
    await page.getByLabel("What kind of document is it?").selectOption("payoff-letter");
    await page.getByRole("button", { name: "Upload and read" }).click();
    const row = page.locator('section[aria-labelledby="docs"] li').filter({ hasText: name });
    await expect(row).toContainText("Needs a person");
    await expect(row).toContainText(SCAN);
    await expect(page.getByRole("status")).toContainText(SCAN);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    // It is also waiting in the open items for this file.
    await expect(page.getByText(`${name}: ${SCAN}`).first()).toBeVisible();
  });

  test("a damaged PDF gets a plain refusal, not an error page", async ({ page }) => {
    await page.goto(`${LIVE}${FILE}`);
    await page.waitForLoadState("networkidle");
    await page.getByLabel("PDF file").setInputFiles({
      name: "broken.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7\nthis is not a real PDF"),
    });
    await page.getByLabel("What kind of document is it?").selectOption("tax-bill");
    await page.getByRole("button", { name: "Upload and read" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "The file is not a valid PDF, or it is damaged. Ask for a fresh copy.",
      }),
    ).toBeVisible();
  });
});
