import { expect, type Page } from "@playwright/test";

/** Puts the shared demo workspace back to the start of the morning. */
export async function resetDemo(page: Page): Promise<void> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Start the demo over" }).click();
  await expect(page.getByText("The demo is back to the start of the morning.")).toBeVisible();
}

/** Switches the person this browser acts as, using the control on the Settings page. */
export async function actAs(page: Page, who: "Processor" | "Closer" | "Manager"): Promise<void> {
  await page.goto("/settings");
  await page.locator("main").getByRole("button", { name: who, exact: true }).click();
  await expect(page.locator("main").getByRole("heading", { name: /^Acting as / })).toContainText(
    { Processor: "Pat Processor", Closer: "Cleo Closer", Manager: "Max Manager" }[who],
  );
}

/** The signed client link for a file, as the staff "Client view" button builds it. */
export async function clientLink(page: Page, fileId: string): Promise<string> {
  await page.goto(`/files/${fileId}`);
  const href = await page.getByRole("link", { name: "Client view" }).getAttribute("href");
  if (href === null) throw new Error("The file has no client link.");
  return href;
}
