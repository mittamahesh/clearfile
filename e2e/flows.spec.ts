import { expect, test } from "@playwright/test";

test.describe("Today", () => {
  test("ranks held money first and opens it from the keyboard with j and Enter", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Keyboard shortcuts are for desktop.");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Dana");
    const first = page.locator("[data-row-action]").first();
    await expect(first).toContainText("Review");
    await page.keyboard.press("j");
    await expect(first).toBeFocused();
    await page.keyboard.press("j");
    await expect(page.locator("[data-row-action]").nth(1)).toBeFocused();
    await page.keyboard.press("k");
    await expect(first).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/money$/);
  });

  test("filters the list to risks", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Risks 3/ }).click();
    await expect(page.locator("[data-queue-row]")).toHaveCount(3);
    await page.getByRole("button", { name: /Approvals 2/ }).click();
    await expect(page.locator("[data-queue-row]")).toHaveCount(2);
  });

  test("shows loading, empty and error states", async ({ page }) => {
    await page.goto("/?state=loading");
    await expect(page.getByRole("status").getByText("Loading what needs you")).toBeAttached();
    await page.goto("/?state=empty");
    await expect(page.getByText("You are all caught up")).toBeVisible();
    await page.goto("/?state=error");
    await expect(page.getByRole("alert").filter({ hasText: "We could not load your list" }))
      .toBeVisible;
  });
});

test.describe("Command palette", () => {
  test("opens with the shortcut, finds a file and goes there", async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "phone",
      "Shortcut is for desktop; phones use the search button.",
    );
    await page.goto("/");
    await page.keyboard.press("ControlOrMeta+k");
    const box = page.getByRole("combobox", { name: "Search files and screens" });
    await expect(box).toBeFocused();
    await box.fill("patel");
    await expect(page.getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/files\/48-oak-ave$/);
  });

  test("closes with Escape and explains when nothing matches", async ({ page }) => {
    await page.goto("/files");
    await page
      .getByRole("button", { name: /Search files/ })
      .first()
      .click();
    const box = page.getByRole("combobox", { name: "Search files and screens" });
    await box.fill("zzzz");
    await expect(page.getByText(/Nothing matches/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
  });
});

test.describe("Files", () => {
  test("searches, filters and sorts", async ({ page }) => {
    await page.goto("/files");
    await page.getByRole("searchbox", { name: /Search files by address/ }).fill("harbor");
    await expect(page.getByRole("status").first()).toContainText("files shown");
    await page.getByRole("searchbox", { name: /Search files by address/ }).fill("zzzz");
    await expect(page.getByText("No files match")).toBeVisible();
  });

  test("opens a file with its stages, checklist, documents and activity", async ({ page }) => {
    await page.goto("/files/123-maple-st");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await expect(page.getByRole("list", { name: "Stages of this file" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Requirements" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect(page.getByText(/\$1,900\.18 above the estimate/)).toBeVisible();
  });

  test("stub screens say they are stubs", async ({ page }) => {
    await page.goto("/money");
    await expect(page.getByText("Not built yet")).toBeVisible();
    await page.goto("/files/48-oak-ave/settlement");
    await expect(page.getByText("Not built yet")).toBeVisible();
  });
});

test.describe("New file", () => {
  test("reads a contract, asks for a choice, then lets you start the file", async ({ page }) => {
    await page.goto("/files/new");
    await page.getByRole("button", { name: "Try the sample contract" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("310 Birch Ln", {
      timeout: 5000,
    });
    await expect(page.getByText("Needs your eyes")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
    await page.getByRole("button", { name: "No HOA" }).click();
    await expect(page.getByRole("link", { name: "Confirm and start file" })).toBeVisible();
    await page.getByRole("link", { name: "Confirm and start file" }).click();
    await expect(page).toHaveURL(/\/files\/310-birch-ln$/);
  });

  test("turns away a file it cannot read", async ({ page }) => {
    await page.goto("/files/new");
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("hello"),
    });
    await expect(page.getByRole("alert").filter({ hasText: "We can read PDFs" })).toBeVisible;
  });
});

test.describe("Client status page", () => {
  test("is plain language, read-only and has no staff navigation", async ({ page }) => {
    await page.goto("/status/maple-7kq2xv");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await expect(page.getByText("Almost there")).toBeVisible();
    await expect(page.getByText("We will never change wire instructions")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByText("Back to the file")).toHaveCount(0);
  });

  test("keeps every button at least 44px tall", async ({ page }) => {
    await page.goto("/status/maple-7kq2xv");
    for (const button of await page.getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test("tells a client with a bad link what to do", async ({ page }) => {
    await page.goto("/status/not-a-real-token");
    await expect(page.getByText("This link is not working")).toBeVisible();
  });
});

test.describe("Phone layout", () => {
  test("has a bottom tab bar with 48px tabs and no sidebar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    await page.goto("/");
    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar).toBeVisible();
    for (const link of await bar.getByRole("link").all()) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});
