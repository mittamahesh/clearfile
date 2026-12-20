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

// Chasing in a live office: a follow-up is only a draft, a person approves it, and nothing is
// sent without that. Its own server and database. Everything is made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
let fileId = "";
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

const AGENT = { name: "Ari Agent", email: "ari@agent.example.test" };

test("starts a file with a late document", async ({ page }) => {
  await signInOn(page, stack, "processor");
  // Closing in 22 days: the contract was due 30 days before, so it is eight days late.
  fileId = await typeFile(page, stack, {
    address: "7 Chase Court, Testville",
    buyer: "Eve Buyer",
    seller: "Flo Seller",
    closingDate: await viewerDay(page, CLOSING_WITH_ONE_LATE_DOCUMENT),
  });
  await startTypedFile(page, fileId);
  await expect(page.getByText(/Overdue since/).first()).toBeVisible();
});

test("drafts a follow-up only when it knows who to write to, and sends nothing", async ({
  page,
}) => {
  await seedContact(stack, fileId, "agent", AGENT);
  await signInOn(page, stack, "processor", `/files/${fileId}`);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  await expect(
    page.getByText("Drafted 1 follow-up. Nothing is sent until someone else approves."),
  ).toBeVisible();
  const followUps = page.getByRole("region", { name: "Follow-ups" });
  await expect(followUps).toContainText("1 waiting for approval");
  await expect(followUps).toContainText(`To ${AGENT.name} <${AGENT.email}>`);
  await expect(followUps).toContainText("written by Pat Example");
  await expect(followUps.getByText("Draft", { exact: true })).toBeVisible();
  await followUps.getByText("Read the message").click();
  await expect(followUps).toContainText("Fully signed purchase contract");

  // What is saved says the same: one draft, still a draft, never sent.
  expect(await savedDrafts(stack)).toEqual([
    expect.objectContaining({ status: "draft", to: `${AGENT.name} <${AGENT.email}>` }),
  ]);
  expect((await savedDrafts(stack))[0]?.sentAt).toBeUndefined();

  // Asking again does not write a second draft for the same document.
  await page.getByRole("button", { name: "Run chasing now" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Nothing|Drafted/ })).toBeVisible();
  expect(await savedDrafts(stack)).toHaveLength(1);

  await page.goto(`${stack.url}/reports`);
  await expect(page.getByText("Follow-ups to approve").locator("..")).toContainText("1");
  await expect(page.getByText("Drafts awaiting approval").locator("..")).toContainText("1");
});

test("will not let the person who wrote a draft approve it", async ({ page }) => {
  await signInOn(page, stack, "processor", `/files/${fileId}`);
  const followUps = page.getByRole("region", { name: "Follow-ups" });
  await followUps.getByRole("button", { name: /Approve and send/ }).click();
  await expect(
    page.getByText(/Pat Example wrote this draft, so someone else has to approve it/),
  ).toBeVisible();
  expect(await savedDrafts(stack)).toEqual([expect.objectContaining({ status: "draft" })]);
});
