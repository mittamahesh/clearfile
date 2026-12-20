import { type Browser, expect, type Page, test } from "@playwright/test";
import { startLiveApp } from "./app-process";
import { AUTH_PASSWORD, emailOf, fillLogin } from "./auth-fixtures";
import { gateway, marker } from "./gateway-fixtures";
import {
  contractText,
  fileIdOf,
  freshContract,
  freshStreet,
  LIVE_URL,
  liveSignIn,
  pasteAndRead,
} from "./live-intake-fixtures";
import { contractLines, textPdf } from "./pdf-fixtures";

// Two limits on reading with AI, and two people saving at once. Everything is made up.

test.describe("the daily AI limit", () => {
  const LIMIT =
    "The daily limit for AI reading has been reached. Try again tomorrow or ask an administrator.";

  async function signedIn(browser: Browser, url: string, role: "processor" | "closer" | "manager") {
    const context = await browser.newContext({ baseURL: url });
    const page = await context.newPage();
    await page.goto("/login?next=%2Ffiles%2Fnew");
    await fillLogin(page, emailOf(role), AUTH_PASSWORD);
    await expect(page.getByRole("heading", { level: 1, name: "New file" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    return page;
  }

  async function read(page: Page, text: string): Promise<void> {
    await page.getByRole("tab", { name: "Paste text" }).click();
    await page.getByLabel("Contract text").fill(text);
    await page.getByRole("button", { name: "Read it" }).click();
  }

  test("a person over their limit is told so, with no AI call and no file; others and typing still work", async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "The limit is checked on desktop.");
    test.setTimeout(120_000);
    // A copy of the app that lets each person read twice a day and the office three times.
    const app = await startLiveApp(3107, {
      AI_UPLOADS_PER_USER_PER_DAY: "2",
      AI_UPLOADS_PER_DAY: "3",
    });
    const api = gateway(request);
    const contexts = [];
    try {
      const pat = await signedIn(browser, app.url, "processor");
      contexts.push(pat.context());
      for (let i = 0; i < 2; i += 1) {
        const c = freshContract(`Limit${i}`, "desktop");
        await pat.goto("/files/new");
        await pat.waitForLoadState("networkidle");
        await read(pat, contractText(c));
        await expect(pat).toHaveURL(/\/files\/new\?file=file-new-/);
        await expect(pat.getByText("7 of 7 values accepted")).toBeVisible();
      }

      // The third is refused before anything is sent to the AI, and no file is made.
      const calls = (await api.calls()).length;
      const over = freshContract("LimitOver", "desktop");
      await pat.goto("/files/new");
      await pat.waitForLoadState("networkidle");
      await read(pat, contractText(over));
      await expect(pat.getByRole("alert").filter({ hasText: LIMIT })).toBeVisible();
      await expect(pat).toHaveURL(/\/files\/new$/);
      // A PDF counts the same way.
      await pat.locator('input[type="file"]:not([multiple])').setInputFiles({
        name: "over.pdf",
        mimeType: "application/pdf",
        buffer: await textPdf([contractLines(over)]),
      });
      await expect(pat.getByRole("alert").filter({ hasText: LIMIT })).toBeVisible();
      expect((await api.calls()).length, "the AI was called").toBe(calls);
      await pat.goto("/files");
      await expect(pat.getByRole("link", { name: over.address })).toHaveCount(0);

      // Typing the details needs no AI, so the limit does not touch it.
      await pat.goto("/files/new");
      await pat.waitForLoadState("networkidle");
      await pat.getByRole("tab", { name: "Type the details" }).click();
      await pat
        .getByLabel("Property address (required)")
        .fill(`${freshStreet("Typed", "limit")} Lane`);
      await pat.getByRole("button", { name: "Create the file" }).click();
      await expect(pat).toHaveURL(/\/files\/new\?file=file-new-/);

      // Someone else has their own count (this is the office's third read)...
      const cleo = await signedIn(browser, app.url, "closer");
      contexts.push(cleo.context());
      await read(cleo, contractText(freshContract("LimitCleo", "desktop")));
      await expect(cleo).toHaveURL(/\/files\/new\?file=file-new-/);
      // ...until the office's own daily total is used up.
      const max = await signedIn(browser, app.url, "manager");
      contexts.push(max.context());
      const after = (await api.calls()).length;
      await read(max, contractText(freshContract("LimitMax", "desktop")));
      await expect(max.getByRole("alert").filter({ hasText: LIMIT })).toBeVisible();
      expect((await api.calls()).length).toBe(after);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await app.stop();
    }
  });
});

test.describe("two people saving at once", () => {
  test.use({ baseURL: LIVE_URL });
  const CHANGED = "Someone else changed this file a moment ago. Reload and try again.";

  test("the slower save is refused in plain words, the faster one is kept, and nothing is lost", async ({
    browser,
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "The race is checked on desktop.");
    test.setTimeout(90_000);
    const slow = freshContract("Slow", testInfo.project.name);
    const quick = `${freshStreet("Quick", testInfo.project.name)}, Austin, TX 78702`;
    await liveSignIn(page, "processor");
    const other = await (await browser.newContext({ baseURL: LIVE_URL })).newPage();
    await other.goto("/login?next=%2Ffiles%2Fnew");
    await fillLogin(other, emailOf("closer"), AUTH_PASSWORD);
    await expect(other.getByRole("heading", { level: 1, name: "New file" })).toBeVisible();
    await other.waitForLoadState("networkidle");

    // Pat starts reading a contract. The AI is slow, so the office changes while it reads.
    await pasteAndRead(page, contractText(slow, [marker("slow")]));
    await expect(page.getByText(/Reading Pasted text/)).toBeVisible();
    // Cleo saves a new file in the meantime.
    await other.getByRole("tab", { name: "Type the details" }).click();
    await other.getByLabel("Property address (required)").fill(quick);
    await other.getByRole("button", { name: "Create the file" }).click();
    await expect(other).toHaveURL(/\/files\/new\?file=file-new-/);
    const quickId = fileIdOf(other);

    // Pat's save loses the race: a plain sentence, not an error page, and nothing of it was kept.
    await expect(page.getByRole("alert").filter({ hasText: CHANGED })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page).toHaveURL(/\/files\/new$/);
    await page.goto("/files");
    await expect(page.getByRole("link", { name: slow.address })).toHaveCount(0);
    // Cleo's file is there, with what she typed.
    await expect(page.getByRole("link", { name: quick })).toBeVisible();
    await page.goto(`/files/${quickId}`);
    await expect(page.getByText(/\(entered by Cleo Example\)/)).toBeVisible();

    // Pat tries again and it goes through.
    await pasteAndRead(page, contractText(slow));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(slow.address);
    await other.context().close();
  });

  test("the same file changed in two windows keeps the last save and the audit trail has both", async ({
    browser,
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Checked on desktop.");
    const address = `${freshStreet("Twice", testInfo.project.name)}, Austin, TX 78702`;
    await liveSignIn(page, "processor");
    await page.getByRole("tab", { name: "Type the details" }).waitFor();
    await page.getByRole("tab", { name: "Type the details" }).click();
    await page.getByLabel("Property address (required)").fill(address);
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const id = fileIdOf(page);
    const other = await (await browser.newContext({ baseURL: LIVE_URL })).newPage();
    await other.goto(`/login?next=${encodeURIComponent(`/files/new?file=${id}`)}`);
    await fillLogin(other, emailOf("manager"), AUTH_PASSWORD);
    await expect(other.getByLabel("Buyer")).toBeVisible();
    // Both windows hold the same form. Each saves a different buyer; neither is rejected, because
    // each save is made on the newest copy of the office, and the audit trail keeps both.
    await page.getByLabel("Buyer").fill("First Buyer");
    await other.getByLabel("Buyer").fill("Second Buyer");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Saved. Everything here was entered by you.")).toBeVisible();
    await other.getByRole("button", { name: "Save details" }).click();
    await expect(other.getByText("Saved. Everything here was entered by you.")).toBeVisible();
    await page.goto(`/files/${id}`);
    await expect(page.getByText(/Buyer Second Buyer/)).toBeVisible();
    await expect(page.getByText(/buyer First Buyer/)).toBeVisible();
    await expect(page.getByText(/buyer Second Buyer/)).toBeVisible();
    await other.context().close();
  });
});
