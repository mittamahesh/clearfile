import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import { signInOn, startTypedFile, typeFile, viewerDay } from "./ops-fixtures";

// A person reads "Jan 16", never "2027-01-16". Opens a file with real due dates and walks every
// screen that can show them, looking at the words on the page. Its own server and database.
// Everything is made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/;

test("no screen of a file with open requirements shows a raw 2027-01-16 style date", async ({
  page,
}) => {
  await signInOn(page, stack, "manager");
  const id = await typeFile(page, stack, {
    address: "9 Dateline Road, Testville",
    buyer: "Una Buyer",
    seller: "Vic Seller",
    price: "300000",
    closingDate: await viewerDay(page, 40),
  });
  await startTypedFile(page, id);
  const screens = [
    "/",
    "/files",
    `/files/${id}`,
    `/files/${id}/settlement`,
    "/inbox",
    "/reports",
    "/settings",
  ];
  for (const path of screens) {
    await page.goto(`${stack.url}${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(text, path).not.toMatch(ISO_DATE);
  }
});
