import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  CLOSING_WITH_ONE_LATE_DOCUMENT,
  savedDrafts,
  seedContact,
  signInOn,
  startTypedFile,
  typeFile,
  viewerDay,
} from "./ops-fixtures";

// What a live office keeps: across a reload, across the server starting again, and across the
// database stopping and coming back. Its own server and database. Everything is made up.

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

const ADDRESS = "21 Keepsake Court, Testville";
const AGENT = { name: "Ari Agent", email: "ari@agent.example.test" };

test("saves a file, its checklist and a drafted follow-up, and shows them again on reload", async ({
  page,
}) => {
  await signInOn(page, stack, "processor");
  fileId = await typeFile(page, stack, {
    address: ADDRESS,
    buyer: "Pia Buyer",
    seller: "Quin Seller",
    price: "280000",
    closingDate: await viewerDay(page, CLOSING_WITH_ONE_LATE_DOCUMENT),
  });
  await startTypedFile(page, fileId);
  clientLink = (
    (await page.getByRole("link", { name: "Client view" }).getAttribute("href")) ?? ""
  ).replace("?preview=1", "");
  await seedContact(stack, fileId, "agent", AGENT);
  await page.goto(`${stack.url}/files/${fileId}`);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  await expect(page.getByText(/Drafted 1 follow-up/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: ADDRESS })).toBeVisible();
  await expect(page.getByText("0 of 5 done")).toBeVisible();
  await expect(page.getByRole("region", { name: "Follow-ups" })).toContainText("1 waiting");
});

test("keeps everything, the session and the client link when the server starts again", async ({
  page,
  browser,
}) => {
  await signInOn(page, stack, "manager", `/files/${fileId}`);
  const before = await savedDrafts(stack);
  await stack.restart();
  // The same browser is still signed in: the session is a signed cookie, not server memory.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: ADDRESS })).toBeVisible();
  await expect(page.getByText("0 of 5 done")).toBeVisible();
  await expect(page.getByRole("region", { name: "Follow-ups" })).toContainText("1 waiting");
  expect(await savedDrafts(stack)).toEqual(before);
  // The audit trail of the saved office still checks out after a restart.
  await page.getByRole("button", { name: "Verify audit chain" }).click();
  await expect(page.getByText(/The audit chain is intact\. All \d+ events link/)).toBeVisible();

  // The client's link still opens with no sign-in, because its secret is the server's setting.
  const stranger = await (await browser.newContext()).newPage();
  const response = await stranger.goto(`${stack.url}${clientLink}`);
  expect(response?.status()).toBe(200);
  await expect(stranger.getByRole("heading", { level: 1, name: ADDRESS })).toBeVisible();
  await stranger.context().close();
  // Files are listed, and nothing is doubled by the restart.
  await page.goto(`${stack.url}/files`);
  await expect(page.getByText("1 file shown")).toBeVisible();
});

test("keeps everything when the database stops and comes back", async ({ page }) => {
  await signInOn(page, stack, "processor", `/files/${fileId}`);
  await stack.database.stop();
  await expect
    .poll(async () => (await fetch(`${stack.url}/api/health`)).json())
    .toEqual({
      status: "ok",
      mode: "live",
      database: "unreachable",
    });
  await stack.database.start();
  await expect
    .poll(async () => (await (await fetch(`${stack.url}/api/health`)).json()).database)
    .toBe("ok");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: ADDRESS })).toBeVisible();
  await expect(page.getByText("0 of 5 done")).toBeVisible();
  // And it can be written to again.
  await page.goto(`${stack.url}/files`);
  await expect(page.getByText("1 file shown")).toBeVisible();
  const second = await typeFile(page, stack, {
    address: "22 Keepsake Court, Testville",
    buyer: "A",
    seller: "B",
  });
  expect(second).not.toBe(fileId);
  await page.goto(`${stack.url}/files`);
  await expect(page.getByText("2 files shown")).toBeVisible();
});
