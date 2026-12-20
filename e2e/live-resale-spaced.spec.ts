import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { gateway } from "./gateway-fixtures";
import { LIVE_URL, liveSignIn } from "./live-intake-fixtures";
import { freshName, newTypedFile, resalePdf } from "./live-resale-fixtures";

// A certificate whose text layer has its letters pulled apart ("S u b d ivis io n In fo rm a t io n")
// is read by the resale reader, on the resale screen and from the drop zone. The model's quotes are
// clean, the page is spaced, and a value is accepted only when its quote is on the cited page.

test.use({ baseURL: LIVE_URL });

const PDF = "application/pdf";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

test("a letter-spaced certificate is read on the resale screen, with its values accepted", async ({
  page,
  request,
}, testInfo) => {
  const project = testInfo.project.name;
  const pdf = await resalePdf(request, freshName("spaced-upload", project), true);
  await liveSignIn(page, "processor");
  const id = await newTypedFile(page, project);
  await page.goto(`/files/${id}/resale`);
  await page.waitForLoadState("networkidle");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "certificate.pdf", mimeType: PDF, buffer: pdf });
  await page.getByRole("button", { name: "Upload and read" }).click();
  await expect(page.getByText("Read twice.", { exact: false }).first()).toBeVisible();
  // The quote the person sees is the clean one, on its page, and the value is accepted.
  await expect(
    page.getByText("Page 2: “Regular assessment: $250.00 per quarter”").first(),
  ).toBeVisible();
  await expect(page.locator('[data-fact="cert.regular_assessment_amount"]')).toContainText(
    "$250.00",
  );
  await expect(page.locator('[data-fact="cert.regular_assessment_amount"]')).not.toContainText(
    "Needs a person",
  );
  await expectNoViolations(page);
});

test("a letter-spaced certificate dropped on a file is recognised and read by the resale reader", async ({
  page,
  request,
}, testInfo) => {
  const project = testInfo.project.name;
  const pdf = await resalePdf(request, freshName("spaced-drop", project), true);
  const api = gateway(request);
  await liveSignIn(page, "processor");
  const id = await newTypedFile(page, project);
  const before = (await api.calls()).filter((call) => call.type === "resale").length;
  await page.goto(`/files/${id}`);
  await page.waitForLoadState("networkidle");
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles({ name: "certificate.pdf", mimeType: PDF, buffer: pdf });
  await expect(page.getByText(/Resale package: Read twice\./)).toBeVisible();
  expect((await api.calls()).filter((call) => call.type === "resale").length - before).toBe(2);
  await page.goto(`/files/${id}/resale`);
  await expect(
    page.getByText("Page 2: “Regular assessment: $250.00 per quarter”").first(),
  ).toBeVisible();
});
