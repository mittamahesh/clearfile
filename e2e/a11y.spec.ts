import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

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
  ["File, payoff review", "/files/123-maple-st"],
  ["File, no checklist yet", "/files/310-birch-ln"],
  ["File, closed", "/files/62-pine-hollow"],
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
  ["Inbox stub", "/inbox"],
  ["Reports stub", "/reports"],
  ["Settings stub", "/settings"],
  ["Client status", "/status/maple-7kq2xv"],
  ["Client status preview", "/status/maple-7kq2xv?preview=1"],
  ["Client status, nothing to do", "/status/oak-3mw9ht"],
  ["Client link that does not work", "/status/not-a-real-token"],
  ["File that does not exist", "/files/nope"],
];

for (const [name, path] of SCREENS) {
  test(`axe: ${name}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1, h2, p").first()).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
  });
}

test("axe: command palette is open", async ({ page }) => {
  await page.goto("/files");
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("combobox", { name: "Search files and screens" })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("axe: intake after reading, with a choice still to make", async ({ page }) => {
  await page.goto("/files/new");
  await page.getByRole("button", { name: "Try the sample contract" }).click();
  await expect(page.getByText("Needs your eyes")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
