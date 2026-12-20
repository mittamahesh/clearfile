import { expect, test } from "@playwright/test";
import { fillLogin } from "./auth-fixtures";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  axeViolations,
  horizontalOverflow,
  signInOn,
  startTypedFile,
  typeFile,
  viewerDay,
} from "./ops-fixtures";

// The saved office's database goes away in the middle of the work. A person must see a plain
// sentence that says what happened and that nothing was changed, never the framework's generic
// error page, and nothing about the server or database may leak. Its own server and database.
// Everything is made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
let fileId = "";
let clientLink = "";
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

const SENTENCE = "The workspace database could not be reached. Nothing was changed.";
const GENERIC = /This page couldn.t load|A server error occurred|Application error/;
const LEAKS = /ECONNREFUSED|ECONNRESET|127\.0\.0\.1|postgres|pglite|digest|stack|at .*\.js:\d+/i;

test("set up: a file with a client link", async ({ page }) => {
  await signInOn(page, stack, "manager");
  fileId = await typeFile(page, stack, {
    address: "30 Outage Lane, Testville",
    buyer: "Ras Buyer",
    seller: "Sid Seller",
    closingDate: await viewerDay(page, 30),
  });
  await startTypedFile(page, fileId);
  clientLink = (
    (await page.getByRole("link", { name: "Client view" }).getAttribute("href")) ?? ""
  ).replace("?preview=1", "");
});

test("every staff page says the database cannot be reached, in plain words, and leaks nothing", async ({
  page,
}) => {
  await signInOn(page, stack, "manager");
  await stack.database.stop();
  try {
    for (const path of [
      "/",
      "/files",
      `/files/${fileId}`,
      "/inbox",
      "/reports",
      "/settings",
      "/money",
    ]) {
      await page.goto(`${stack.url}${path}`);
      const text = await page.locator("body").innerText();
      expect(text, path).toContain(SENTENCE);
      expect(text, path).not.toMatch(GENERIC);
      expect(text, path).not.toMatch(LEAKS);
      await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" }), path).toBeVisible();
    }
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(`${stack.url}/files`);
      expect(await axeViolations(page), colorScheme).toEqual([]);
      expect(await horizontalOverflow(page), colorScheme).toBeLessThanOrEqual(0);
    }
    // The health check still answers, and says so in one word.
    const health = await page.request.get(`${stack.url}/api/health`);
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", mode: "live", database: "unreachable" });
    // The deep check, for an uptime monitor, says 503 while it is down.
    const deep = await page.request.get(`${stack.url}/api/health?deep=1`);
    expect(deep.status()).toBe(503);
    expect(await deep.json()).toEqual({
      status: "unavailable",
      mode: "live",
      database: "unreachable",
    });
  } finally {
    await stack.database.start();
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Files" })).toBeVisible();
  // Back up: the deep check is 200 again.
  const deep = await page.request.get(`${stack.url}/api/health?deep=1`);
  expect(deep.status()).toBe(200);
  expect(await deep.json()).toEqual({ status: "ok", mode: "live", database: "ok" });
});

test("a client's link says it cannot be shown right now, and gives the office's number", async ({
  page,
  browser,
}) => {
  await stack.database.stop();
  try {
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(`${stack.url}${clientLink}`);
    const text = await stranger.locator("body").innerText();
    expect(text).not.toMatch(GENERIC);
    expect(text).not.toMatch(LEAKS);
    expect(text).toContain("(512) 555-0100");
    expect(text).toMatch(/try again/i);
    await stranger.context().close();
  } finally {
    await stack.database.start();
  }
  await page.goto(`${stack.url}${clientLink}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "30 Outage Lane, Testville" }),
  ).toBeVisible();
});

test("saving while the database is down keeps what was typed, and nothing is half saved", async ({
  page,
}) => {
  await signInOn(page, stack, "manager");
  await page.goto(`${stack.url}/files/new`);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill("31 Outage Lane, Testville");
  await page.getByLabel("Buyer").fill("Tia Buyer");
  await page.getByLabel("Seller").fill("Uma Seller");
  await stack.database.stop();
  try {
    await page.getByRole("button", { name: "Create the file" }).click();
    await expect(page.getByRole("alert").filter({ hasText: SENTENCE })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(GENERIC);
    await expect(page.getByLabel("Property address (required)")).toHaveValue(
      "31 Outage Lane, Testville",
    );
  } finally {
    await stack.database.start();
  }
  // The same form, sent again once the database is back, makes the file exactly once.
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  await page.goto(`${stack.url}/files`);
  await expect(page.getByText("2 files shown")).toBeVisible();
});

test("signing in while the database is down says so, and works again after", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await stack.database.stop();
  try {
    await page.goto(`${stack.url}/login`);
    await fillLogin(page, "pat@example.test", "synthetic e2e password 1");
    await expect(page.getByRole("alert").filter({ hasText: SENTENCE })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(GENERIC);
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await stack.database.start();
  }
  // The email is kept in the form; the password is typed again.
  await expect(page.getByLabel("Email")).toHaveValue("pat@example.test");
  await fillLogin(page, "pat@example.test", "synthetic e2e password 1");
  await expect(page).not.toHaveURL(/\/login/);
  await page.context().close();
});
