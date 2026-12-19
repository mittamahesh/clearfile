import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { clientLink, resetDemo } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://localhost:3100" });
  await resetDemo(page);
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage({ baseURL: "http://localhost:3100" });
  await resetDemo(page);
  await page.close();
});

/** Every screen, in every state we can reach, must have no automatically detectable violations. */
const SCREENS: Array<[string, string]> = [
  ["Today", "/"],
  ["Today, loading", "/?state=loading"],
  ["Today, empty", "/?state=empty"],
  ["Today, error", "/?state=error"],
  ["Files", "/files"],
  ["Files, loading", "/files?state=loading"],
  ["Files, empty", "/files?state=empty"],
  ["Files, error", "/files?state=error"],
  ["New file", "/files/new"],
  ["File, payoff review", "/files/file-123-maple"],
  ["File, review of the payoff letter", "/files/file-123-maple?doc=doc-payoff-maple#review"],
  ["File, no checklist yet", "/files/file-310-birch"],
  ["File that does not exist", "/files/nope"],
  ["Settlement, fees over a limit", "/files/48-oak-ave/settlement"],
  ["Settlement, payoff that expires", "/files/123-maple-st/settlement"],
  ["Settlement, nothing read yet", "/files/310-birch-ln/settlement"],
  ["Settlement, loading", "/files/48-oak-ave/settlement?state=loading"],
  ["Settlement, empty", "/files/48-oak-ave/settlement?state=empty"],
  ["Settlement, error", "/files/48-oak-ave/settlement?state=error"],
  ["Money gate, held wire", "/money"],
  ["Money gate, waiting on instructions", "/money?file=77-elm-st"],
  ["Money gate, loading", "/money?state=loading"],
  ["Money gate, empty", "/money?state=empty"],
  ["Money gate, error", "/money?state=error"],
  ["Inbox", "/inbox"],
  ["Inbox, a held email", "/inbox?email=email-phishing-verify"],
  ["Inbox, a matched email", "/inbox?email=email-maple-payoff"],
  ["Reports", "/reports"],
  ["Settings", "/settings"],
  ["Client link that does not work", "/status/not-a-real-token"],
];

for (const [name, path] of SCREENS) {
  test(`axe: ${name}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main").locator("h1, h2, p").first()).toBeVisible();
    await expectNoViolations(page);
  });
}

/**
 * The same screens again on a dark device ("System" follows it). Text contrast is where a second
 * theme usually breaks, and axe checks it on the colours actually drawn.
 */
test.describe("dark theme", () => {
  test.use({ colorScheme: "dark" });

  for (const [name, path] of SCREENS) {
    test(`axe, dark: ${name}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main").locator("h1, h2, p").first()).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
      ).toBe("rgb(19, 17, 31)");
      await expectNoViolations(page);
    });
  }
});

test("axe: client status pages", async ({ page }) => {
  for (const fileId of ["file-123-maple", "file-48-oak"]) {
    await page.goto(await clientLink(page, fileId));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoViolations(page);
  }
});

test("axe: command palette is open", async ({ page }) => {
  await page.goto("/files");
  // The shortcut only works once the page's scripts have loaded; a slow machine needs the wait.
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("combobox", { name: "Search files and screens" })).toBeVisible();
  await expectNoViolations(page);
});

test("axe: a field row is open on the review", async ({ page }) => {
  await page.goto("/files/file-123-maple?doc=doc-payoff-maple");
  await page.getByRole("button", { name: /Good-through date/ }).click();
  await expect(page.locator("mark")).toBeVisible();
  await expectNoViolations(page);
});

test("axe: intake after reading, with a choice still to make", async ({ page }) => {
  await page.goto("/files/new");
  await page.getByRole("button", { name: "Try the sample contract" }).click();
  await page.getByRole("button", { name: /Closing date/ }).click();
  await expect(page.getByRole("button", { name: "Use this value" })).toBeVisible();
  // The sample contract arrives by a soft navigation; axe must not run before the title is set.
  await expect(page).toHaveTitle(/Clearfile/);
  await expectNoViolations(page);
});

test("axe: the simulate inbound menu is open", async ({ page }) => {
  await page.goto("/inbox");
  await page.getByRole("button", { name: /Simulate inbound/ }).click();
  await expect(page.getByText("Pick an email to arrive now")).toBeVisible();
  await expectNoViolations(page);
});
