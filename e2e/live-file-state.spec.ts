import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import {
  contractText,
  fileIdOf,
  freshContract,
  freshStreet,
  LIVE_URL,
  liveSignIn,
  openNewFile,
  pasteAndRead,
} from "./live-intake-fixtures";

// The state of a file decides its practice model. A Washington file is an escrow file, a Texas file
// a title company file, and a state that cannot be read is never made up silently. Live workspace
// (port 3104), sign-in on. Every address and name here is made up.

test.use({ baseURL: LIVE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const ESCROW = "Escrow practice. At closing: escrow officer.";

const statePanel = (page: Page) => page.getByRole("region", { name: "State of the file" });

async function typeDetails(page: Page, address: string): Promise<void> {
  await openNewFile(page);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(address);
  await page.getByLabel("Buyer").fill("Priya Natarajan");
  await page.getByLabel("Seller").fill("Tomas Brandvold");
  await page.getByLabel("Closing date").fill("2027-02-12");
}

test.describe("a typed file", () => {
  test("reads the state from the address, runs the escrow model for Washington and keeps it", async ({
    page,
  }, testInfo) => {
    const address = `${freshStreet("Capitol", testInfo.project.name)}, Olympia, WA 98501`;
    await liveSignIn(page, "processor");
    await openNewFile(page);
    await page.getByRole("tab", { name: "Type the details" }).click();
    // Nothing to read yet: the office's home state is where it starts.
    await expect(page.getByLabel("State (required)")).toHaveValue("TX");
    await page.getByLabel("Property address (required)").fill(address);
    await expect(page.getByLabel("State (required)")).toHaveValue("WA");
    await page.getByLabel("Buyer").fill("Priya Natarajan");
    await page.getByLabel("Seller").fill("Tomas Brandvold");
    await page.getByLabel("Closing date").fill("2027-02-12");
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const id = fileIdOf(page);
    await page.reload();
    await expect(page.getByLabel("State (required)")).toHaveValue("WA");

    // The file page follows the file's own state and practice model.
    await page.goto(`/files/${id}`);
    await expect(statePanel(page)).toContainText("WA, Washington");
    await expect(statePanel(page)).toContainText(ESCROW);
    await expect(page.getByText("Title company practice")).toHaveCount(0);
    await expect(page.getByText(/Details entered by hand:/)).toContainText("state WA");

    // Starting the file builds the checklist for Washington, and it stays after a reload.
    await page.goto(`/files/new?file=${id}`);
    await page.getByRole("button", { name: "Start the file" }).click();
    await expect(page).toHaveURL(new RegExp(`/files/${id}$`));
    for (const label of [
      "Closing attendees confirmed: escrow officer",
      "Signed escrow instructions",
    ]) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await page.reload();
    await expect(statePanel(page)).toContainText(ESCROW);
    await expect(
      page.getByText("Closing attendees confirmed: escrow officer", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Closing attendees confirmed: closer", { exact: false }),
    ).toHaveCount(0);
  });

  test("keeps the state a person chose, even when the address is typed afterwards", async ({
    page,
  }, testInfo) => {
    const street = freshStreet("Chosen", testInfo.project.name);
    await liveSignIn(page, "closer");
    await typeDetails(page, street);
    await page.getByLabel("State (required)").selectOption("NY");
    await page.getByLabel("Property address (required)").fill(`${street}, Olympia, WA 98501`);
    await expect(page.getByLabel("State (required)")).toHaveValue("NY");
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const id = fileIdOf(page);
    await page.goto(`/files/${id}`);
    await expect(statePanel(page)).toContainText("NY, New York");
    await expect(statePanel(page)).toContainText(
      "Attorney practice. At closing: attorney, buyer, seller.",
    );
  });
});

test.describe("a file read from a contract", () => {
  test("takes the state from the address the contract gives", async ({ page }, testInfo) => {
    const street = freshStreet("Tumwater", testInfo.project.name);
    const contract = freshContract("State", testInfo.project.name, {
      address: `${street}, Tumwater, WA 98501`,
    });
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract));
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(statePanel(page)).toContainText("WA, Washington");
    await expect(statePanel(page)).toContainText(ESCROW);
    await expect(page.getByText("State not found in the address")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeEnabled();
  });

  test("says when the address has no state, and never settles on one without a person", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Nostate", testInfo.project.name, {
      address: `${freshStreet("Nostate", testInfo.project.name)}, Round Rock`,
    });
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract));
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const id = fileIdOf(page);
    await expect(
      page.getByText("State not found in the address: set to TX. Change it."),
    ).toBeVisible();
    const start = page.getByRole("button", { name: "Confirm and start file" });
    await expect(start).toBeDisabled();
    await expect(
      page.getByText("Confirm or change the state to continue. Nothing is guessed for you."),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    // The notice is also on the file page, with the same way to change it.
    await page.goto(`/files/${id}`);
    await expect(
      page.getByText("State not found in the address: set to TX. Change it."),
    ).toBeVisible();

    await page.goto(`/files/new?file=${id}`);
    await page.getByLabel("Change the state").selectOption("WA");
    await page.getByRole("button", { name: "Confirm the state" }).click();
    await expect(page.getByText("State not found in the address")).toHaveCount(0);
    await expect(statePanel(page)).toContainText("WA, Washington");
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page).toHaveURL(new RegExp(`/files/${id}$`));
    await expect(page.getByText("Signed escrow instructions", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Changed the state from TX (assumed, not in the address) to WA"),
    ).toBeVisible();

    // The state is fixed once the checklist is built, and it survives a reload.
    await page.reload();
    await expect(statePanel(page)).toContainText(ESCROW);
    await expect(page.getByLabel("Change the state")).toHaveCount(0);
  });
});
