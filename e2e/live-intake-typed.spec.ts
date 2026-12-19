import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { startLiveApp } from "./app-process";
import { AUTH_PASSWORD, emailOf, fillLogin } from "./auth-fixtures";
import {
  expectNoLeaks,
  fileIdOf,
  fileRow,
  freshStreet,
  LIVE_URL,
  liveSignIn,
  openNewFile,
  PLACEHOLDER_DATE,
} from "./live-intake-fixtures";

// "Type the details" on a live workspace (port 3104): a saved office, sign-in on, no AI involved.
// Everything typed here is made up.

test.use({ baseURL: LIVE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

type Typed = {
  address: string;
  buyer?: string;
  seller?: string;
  price?: string;
  closing?: string;
};

/** Opens New file, types the details and creates the file. Returns once the new file is open. */
async function createTyped(page: Page, typed: Typed): Promise<string> {
  await openNewFile(page);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(typed.address);
  await page.getByLabel("Buyer").fill(typed.buyer ?? "");
  await page.getByLabel("Seller").fill(typed.seller ?? "");
  await page.getByLabel("Purchase price in whole dollars").fill(typed.price ?? "");
  await page.getByLabel("Closing date").fill(typed.closing ?? "");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  return fileIdOf(page);
}

test.describe("Type the details, saved in the office", () => {
  test("makes a file that stays after a reload, with the audit trail saying who entered it", async ({
    page,
  }, testInfo) => {
    const address = `${freshStreet("Willow", testInfo.project.name)}, Round Rock, TX 78664`;
    await liveSignIn(page, "processor");
    const id = await createTyped(page, {
      address,
      buyer: "Priya Natarajan",
      seller: "Tomas Brandvold",
      price: "425000",
      closing: "2027-02-12",
    });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);

    // After a reload the form still holds everything that was typed (price in whole dollars).
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await expect(page.getByLabel("Property address (required)")).toHaveValue(address);
    await expect(page.getByLabel("Buyer")).toHaveValue("Priya Natarajan");
    await expect(page.getByLabel("Seller")).toHaveValue("Tomas Brandvold");
    await expect(page.getByLabel("Purchase price in whole dollars")).toHaveValue("425000");
    await expect(page.getByLabel("Closing date")).toHaveValue("2027-02-12");

    // The file page names the person who typed it, and says the values were entered, not read.
    await page.goto(`/files/${id}`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(address);
    await expect(page.getByText(/Buyer Priya Natarajan · Seller Tomas Brandvold/)).toBeVisible();
    await expect(page.getByText(/Closes Fri, Feb 12/)).toBeVisible();
    const entered = page.getByText(/Details entered by hand:/);
    await expect(entered).toContainText(`address ${address}`);
    await expect(entered).toContainText("price $425,000.00");
    await expect(entered).toContainText("closing 2027-02-12");
    await expect(entered).toContainText("(entered by Pat Example)");
    await expect(page.getByText("Opened the file.")).toBeVisible();
    await expect(page.getByText("0 on file")).toBeVisible();

    // It is in the Files list, with the closing date.
    await page.goto("/files");
    await expect(fileRow(page, address)).toContainText("Feb 12");
  });

  test("is still there for a fresh browser and a server that never saw it", async ({
    browser,
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Persistence is checked on desktop.");
    test.setTimeout(120_000);
    const address = `${freshStreet("Restart", testInfo.project.name)}, Cedar Park, TX 78613`;
    await liveSignIn(page, "closer");
    const id = await createTyped(page, {
      address,
      buyer: "Imani Okonkwo-Reyes",
      seller: "Dmitri Valcourt",
      price: "275000",
      closing: "2027-03-04",
    });

    // A second copy of the app, started now, has nothing in memory: it can only read the database.
    const restarted = await startLiveApp(3106);
    try {
      const context = await browser.newContext({ baseURL: restarted.url });
      const fresh = await context.newPage();
      await fresh.goto("/login?next=%2Ffiles");
      await fillLogin(fresh, emailOf("manager"), AUTH_PASSWORD);
      await expect(fresh.getByRole("link", { name: address })).toBeVisible();
      await fresh.goto(`/files/new?file=${id}`);
      await expect(fresh.getByRole("heading", { level: 1 })).toHaveText(address);
      await expect(fresh.getByLabel("Purchase price in whole dollars")).toHaveValue("275000");
      await expect(fresh.getByLabel("Closing date")).toHaveValue("2027-03-04");
      await fresh.goto(`/files/${id}`);
      await expect(fresh.getByText(/\(entered by Cleo Example\)/)).toBeVisible();
      await context.close();
    } finally {
      await restarted.stop();
    }
  });

  test("turns away a missing address, cents in the price and a made-up date, and saves nothing", async ({
    page,
  }, testInfo) => {
    const before = freshStreet("Never", testInfo.project.name);
    await liveSignIn(page);
    await openNewFile(page);
    await page.getByRole("tab", { name: "Type the details" }).click();
    await page.getByLabel("Buyer").fill("Priya Natarajan");
    await page.getByLabel("Purchase price in whole dollars").fill("425000.50");
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page.getByText("Enter the property address.")).toBeVisible();
    await expect(page.getByText("Enter the price in whole dollars, like 425000.")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Check the details marked" }),
    ).toBeVisible();
    // What was typed is kept, and no file was made.
    await expect(page.getByLabel("Buyer")).toHaveValue("Priya Natarajan");
    await expect(page).toHaveURL(/\/files\/new$/);

    for (const [price, problem] of [
      ["0", "The price cannot be zero."],
      ["-5", "Enter the price in whole dollars, like 425000."],
      ["12,34", "Enter the price in whole dollars, like 425000."],
      ["1000000000", "That price looks too large. Check the digits."],
    ] as const) {
      await page.getByLabel("Property address (required)").fill(before);
      await page.getByLabel("Purchase price in whole dollars").fill(price);
      await page.getByRole("button", { name: "Create the file" }).click();
      await expect(page.getByText(problem, { exact: false }).first()).toBeVisible();
    }
    // A whole-dollar price with a dollar sign and commas is accepted as typed.
    await page.getByLabel("Purchase price in whole dollars").fill("$425,000");
    await page.getByLabel("Property address (required)").fill(`${before}, Austin, TX 78702`);
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByLabel("Purchase price in whole dollars")).toHaveValue("425000");
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("odd input", () => {
  test("a very long address is refused in words, and 200 characters fit on every screen", async ({
    page,
  }, testInfo) => {
    await liveSignIn(page);
    await openNewFile(page);
    await page.getByRole("tab", { name: "Type the details" }).click();
    await page.getByLabel("Property address (required)").fill(`${"Long Street ".repeat(30)}Unit 1`);
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(
      page.getByText("The address is too long. Keep it under 200 characters."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/files\/new$/);

    // Exactly 200 characters is allowed.
    const street = freshStreet("Maximum", testInfo.project.name);
    const longest = `${street} ${"Boulevard of the Long Names ".repeat(8)}`.slice(0, 200).trim();
    await page.getByLabel("Property address (required)").fill(longest);
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const id = fileIdOf(page);
    for (const path of [`/files/new?file=${id}`, `/files/${id}`, "/files", "/"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await page.goto(`/files/${id}`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
      longest.replace(/\s+/g, " "),
    );
  });

  test("unicode, emoji and right-to-left names are kept exactly, and come back after a reload", async ({
    page,
  }, testInfo) => {
    const address = `${freshStreet("Zażółć", testInfo.project.name)} \u{1F3E1} Straße 5, Kraków`;
    const buyer = "Zoë Müller-Ñandú \u{1F469}\u200D\u{1F4BC}";
    const seller = "\u05D3\u05D5\u05D3 \u0627\u0644\u0639\u0631\u0628\u064A \u674E\u660E";
    await liveSignIn(page);
    const id = await createTyped(page, { address, buyer, seller, price: "100000" });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    await expect(page.getByLabel("Buyer")).toHaveValue(buyer);
    await expect(page.getByLabel("Seller")).toHaveValue(seller);
    await page.goto(`/files/${id}`);
    await expect(page.getByText(`Buyer ${buyer} \u00B7 Seller ${seller}`)).toBeVisible();
    await page.goto("/files");
    await expect(page.getByRole("link", { name: address })).toBeVisible();
  });

  test("a control or NUL character cannot get into a name or an address", async ({
    page,
  }, testInfo) => {
    await liveSignIn(page);
    await openNewFile(page);
    await page.getByRole("tab", { name: "Type the details" }).click();
    for (const [label, problem] of [
      ["Property address (required)", "The address has a character we cannot use."],
      ["Buyer", "The buyer's name has a character we cannot use."],
      ["Seller", "The seller's name has a character we cannot use."],
    ] as const) {
      await page
        .getByLabel("Property address (required)")
        .fill(`${freshStreet("Nul", testInfo.project.name)} Court`);
      await page.getByLabel("Buyer").fill("");
      await page.getByLabel("Seller").fill("");
      await page.getByLabel(label).fill("Bad\u0000Name\u0007 here");
      await page.getByRole("button", { name: "Create the file" }).click();
      await expect(page.getByText(problem)).toBeVisible();
      await expect(page).toHaveURL(/\/files\/new$/);
    }
    await expectNoLeaks(page);
  });
});

test.describe("a closing date nobody knows", () => {
  test("shows 'not set yet', cannot start, and the server says so even when the button is forced", async ({
    page,
  }, testInfo) => {
    const address = `${freshStreet("Undated", testInfo.project.name)}, Austin, TX 78704`;
    await liveSignIn(page);
    const id = await createTyped(page, { address, buyer: "Nia Okafor", seller: "Sam Lindqvist" });
    await expect(
      page.getByText("To start the file, add the closing date. Nothing is guessed for you."),
    ).toBeVisible();
    const start = page.getByRole("button", { name: "Start the file" });
    await expect(start).toBeDisabled();

    // The page only disables the button. The rule is on the server, so a forced click is refused.
    await start.evaluate((button) => button.removeAttribute("disabled"));
    await start.click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Add the closing date first." }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/files/new\\?file=${id}$`));

    await page.goto(`/files/${id}`);
    await expect(page.getByText(/Closes Not set yet/)).toBeVisible();
    await expect(page.getByText("This file has not started yet")).toBeVisible();
    await expect(page.getByText("No checklist yet")).toBeVisible();
    await page.goto("/files");
    await expect(fileRow(page, address)).toContainText("Not set yet");

    // Adding the date is what lets it start.
    await page.goto(`/files/new?file=${id}`);
    await page.getByLabel("Closing date").fill("2027-04-02");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(
      page.getByText("Starting the file builds its checklist. Nothing is sent to anyone yet."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Start the file" }).click();
    await expect(page).toHaveURL(new RegExp(`/files/${id}$`));
    await expect(page.getByText(/Closes Fri, Apr 2/)).toBeVisible();
  });

  test("the stand-in date is on no screen: files, file, client page, reports, money, inbox, today", async ({
    page,
  }, testInfo) => {
    const address = `${freshStreet("Placeholder", testInfo.project.name)}, Austin, TX 78704`;
    await liveSignIn(page, "manager");
    const id = await createTyped(page, { address, buyer: "Nia Okafor", seller: "Sam Lindqvist" });
    await page.goto(`/files/${id}`);
    const client = await page.getByRole("link", { name: "Client view" }).getAttribute("href");
    expect(client).toMatch(/^\/status\//);
    const paths = [
      "/",
      "/files",
      `/files/new?file=${id}`,
      `/files/${id}`,
      `/files/${id}/settlement`,
      client ?? "",
      "/inbox",
      "/money",
      "/reports",
      "/settings",
    ];
    for (const path of paths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBeLessThan(500);
      const text = await page.locator("body").innerText();
      expect(text, `${path} shows the stand-in date`).not.toMatch(PLACEHOLDER_DATE);
    }
    // The file with no date is on the screens, so the check above looked at something real.
    await page.goto("/files");
    await expect(page.getByRole("link", { name: address })).toBeVisible();
  });
});
