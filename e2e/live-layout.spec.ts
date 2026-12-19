import { expect, test } from "@playwright/test";
import { freshStreet, LIVE_URL, liveSignIn, openNewFile } from "./live-intake-fixtures";

// A long address with nothing in it to break on (a pasted link, a parcel string) must wrap inside
// the screen, not push the page sideways. Made-up address.

test.use({ baseURL: LIVE_URL });

test("a 200-character address with no spaces stays inside the screen", async ({
  page,
}, testInfo) => {
  const street = freshStreet("Unbroken", testInfo.project.name).replaceAll(" ", "-");
  const address = `${street}-${"x".repeat(200 - street.length - 1)}`;
  expect(address).toHaveLength(200);
  await liveSignIn(page);
  await openNewFile(page);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(address);
  await page.getByLabel("Buyer").fill("Priya Natarajan");
  await page.getByLabel("Seller").fill("Tomas Brandvold");
  await page.getByLabel("Closing date").fill("2027-02-12");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  const id = new URL(page.url()).searchParams.get("file");
  for (const path of [
    `/files/new?file=${id}`,
    `/files/${id}`,
    `/files/${id}/settlement`,
    "/files",
    "/",
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
  }
});
