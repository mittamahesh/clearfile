import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { gateway, marker } from "./gateway-fixtures";
import { LIVE_URL, liveSignIn } from "./live-intake-fixtures";
import { mixedBundle, newTypedFile } from "./live-resale-fixtures";
import { textPdf } from "./pdf-fixtures";

// A PDF that holds several documents is offered back to the person, with nothing read, and read part
// by part after one click. Every PDF is built here from made-up lines and the AI is the scripted
// gateway (e2e/fake-gateway.ts). Nothing leaves the machine and nothing is sent to anyone.

test.use({ baseURL: LIVE_URL });

const PDF = "application/pdf";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const dropInput = (page: Page) => page.locator('input[type="file"][multiple]');
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function noViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

const counts = async (request: Parameters<typeof gateway>[0]) => {
  const calls = await gateway(request).calls();
  const of = (type: string) => calls.filter((call) => call.type === type).length;
  return { bundle: of("bundle"), kind: of("kind-check"), read: of("read"), resale: of("resale") };
};

test("a mixed bundle is offered first, then each part is read by its own reader after one click", async ({
  page,
  request,
}, testInfo) => {
  const project = testInfo.project.name;
  const bundle = await mixedBundle(request, project);
  await liveSignIn(page, "processor");
  const id = await newTypedFile(page, project);
  await page.goto(`/files/${id}`);
  await page.waitForLoadState("networkidle");
  const before = await counts(request);

  await dropInput(page).setInputFiles({ name: "bundle.pdf", mimeType: PDF, buffer: bundle.pdf });
  const { first, last } = bundle.certificate;
  const question = page.getByText(/^This PDF looks like 4 documents:/);
  await expect(question).toBeVisible();
  await expect(question).toContainText(
    `ACORD insurance certificate (pp 1-2), homeowner directory form (p 3), welcome letter (p 4), HOA certificate (pp ${first}-${last}).`,
  );
  await expect(question).toContainText(
    "1 repeated page and 1 blank page will be left out. Read them?",
  );
  // Nothing was read or filed: one look at the PDF, and no reader has run.
  const asked = await counts(request);
  expect(asked.bundle - before.bundle).toBe(1);
  expect(asked.kind - before.kind).toBe(0);
  expect(asked.read - before.read).toBe(0);
  expect(asked.resale - before.resale).toBe(0);
  await noViolations(page);
  if (project === "phone") expect(await overflow(page)).toBeLessThanOrEqual(0);

  // One click reads every part.
  await page.getByRole("button", { name: "Read the 4 documents" }).click();
  const list = page.getByRole("list", { name: "Documents being read" });
  await expect(list).toContainText("bundle.pdf (pp 1-2): Needs a person.");
  await expect(list).toContainText("bundle.pdf (p 3): Needs a person.");
  await expect(list).toContainText("bundle.pdf (p 4): Needs a person.");
  await expect(list).toContainText(`bundle.pdf (pp ${first}-${last}): Read as HOA statement`);
  await expect(list).toContainText("Resale package: Read twice.");
  const read = await counts(request);
  expect(read.kind - asked.kind).toBe(4);
  expect(read.resale - asked.resale).toBe(2);
  expect(read.bundle - asked.bundle).toBe(0);
  await noViolations(page);
  if (project === "phone") expect(await overflow(page)).toBeLessThanOrEqual(0);

  // The certificate part is the file's resale package, read from its own pages.
  await page.goto(`/files/${id}/resale`);
  await expect(
    page.getByText("Page 2: “Regular assessment: $250.00 per quarter”").first(),
  ).toBeVisible();
});

test("a person can keep a bundle as one document", async ({ page, request }, testInfo) => {
  const project = testInfo.project.name;
  const bundle = await mixedBundle(request, project);
  await liveSignIn(page, "processor");
  const id = await newTypedFile(page, project);
  await page.goto(`/files/${id}`);
  await page.waitForLoadState("networkidle");
  await dropInput(page).setInputFiles({ name: "bundle.pdf", mimeType: PDF, buffer: bundle.pdf });
  await expect(page.getByText(/^This PDF looks like 4 documents:/)).toBeVisible();
  const asked = await counts(request);
  await page.getByRole("button", { name: "Read as one document" }).click();
  await expect(page.getByRole("list", { name: "Documents being read" })).not.toContainText(
    "This PDF looks like",
  );
  await expect.poll(async () => (await counts(request)).kind - asked.kind).toBe(1);
  expect((await counts(request)).bundle - asked.bundle).toBe(0);
});

test("a failed kind check says what really happened", async ({ page }, testInfo) => {
  const project = testInfo.project.name;
  await liveSignIn(page, "processor");
  const id = await newTypedFile(page, project);
  await page.goto(`/files/${id}`);
  await page.waitForLoadState("networkidle");
  const pages = (scenario: string) => [
    [marker(scenario), "First page of a made-up document"],
    ["Second page of a made-up document"],
  ];
  await dropInput(page).setInputFiles({
    name: "service.pdf",
    mimeType: PDF,
    buffer: await textPdf(pages("http500")),
  });
  await expect(page.getByText(/could not check what kind of document this is/)).toBeVisible();
  await dropInput(page).setInputFiles({
    name: "garbled.pdf",
    mimeType: PDF,
    buffer: await textPdf(pages("garbage")),
  });
  await expect(
    page.getByText(/answer about what kind of document this is could not be understood/),
  ).toBeVisible();
});
