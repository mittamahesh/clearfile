import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  axeViolations,
  CLOSING_WITH_ONE_LATE_DOCUMENT,
  horizontalOverflow,
  savedApprovalTrail,
  savedDrafts,
  seedContact,
  signInOn,
  startTypedFile,
  typeFile,
  viewerDay,
} from "./ops-fixtures";

// What chasing says and does in a live office, where no message can be mailed yet and a typed file
// has nobody saved to write to. It must say so, and never claim a send that did not happen. Its own
// server and database. Everything is made up.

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

test("says why nothing was drafted when nobody is saved to write to", async ({ page }) => {
  await signInOn(page, stack, "processor");
  fileId = await typeFile(page, stack, {
    address: "8 Quiet Close, Testville",
    buyer: "Gus Buyer",
    seller: "Hal Seller",
    closingDate: await viewerDay(page, CLOSING_WITH_ONE_LATE_DOCUMENT),
  });
  await startTypedFile(page, fileId);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  const answer = page.getByRole("status").filter({ hasText: /No contact|nobody to write to/i });
  await expect(answer).toBeVisible();
  // It must not claim that every late item already has a follow-up: none does.
  await expect(page.getByText("Every late item already has a follow-up")).toHaveCount(0);
  expect(await savedDrafts(stack)).toEqual([]);
});

test("will not tell the person who wrote a draft to switch who they act as", async ({ page }) => {
  await seedContact(stack, fileId, "agent", AGENT);
  await signInOn(page, stack, "processor", `/files/${fileId}`);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  await expect(page.getByText(/Drafted 1 follow-up/)).toBeVisible();
  const before = await savedApprovalTrail(stack);
  await page
    .getByRole("region", { name: "Follow-ups" })
    .getByRole("button", { name: /^Approve/ })
    .click();
  const refusal = page.getByText(/Pat Example wrote this draft, so someone else has to approve it/);
  await expect(refusal).toBeVisible();
  // A refusal leaves nothing half-written: no pending approval request and no audit entry for one.
  expect(await savedApprovalTrail(stack)).toEqual(before);
  expect(await savedDrafts(stack)).toMatchObject([{ status: "draft" }]);
  // In a live office nobody can switch who they act as: they sign in as themselves.
  await expect(page.getByText(/Switch the person you are acting as/)).toHaveCount(0);
});

test("when someone else approves, says nothing was mailed and does not call it sent", async ({
  page,
}) => {
  await signInOn(page, stack, "manager", `/files/${fileId}`);
  const followUps = page.getByRole("region", { name: "Follow-ups" });
  // This office has no mail settings: the card says so before anyone presses anything, and the
  // button does not promise a send.
  await expect(followUps).toContainText(
    "Sending is not set up: approval records your decision only.",
  );
  await expect(followUps.getByRole("button", { name: /Approve and send/ })).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await followUps.getByRole("button", { name: /^Approve/ }).click();
  const answer = page.getByRole("status").filter({ hasText: /Approved/ });
  await expect(answer).toBeVisible();
  const said = (await answer.first().innerText()).toLowerCase();
  expect(said).not.toContain("sent to");
  expect(said).not.toContain("demo");
  expect(said).toContain("not sent");
  expect(said).toContain("sending is not set up: approval records your decision only");

  // What is kept says the same: approved, never sent.
  const [draft] = await savedDrafts(stack);
  expect(draft).toMatchObject({ status: "approved" });
  expect(draft?.sentAt).toBeUndefined();

  // The file shows it as approved and unsent, not as "Sent", and offers no second approval.
  await page.reload();
  await expect(followUps.getByText("Sent", { exact: true })).toHaveCount(0);
  await expect(followUps.getByText("Approved, not sent")).toBeVisible();
  await expect(followUps.getByRole("button", { name: /Approve|Send/ })).toHaveCount(0);
  await expect(followUps).toContainText("Nothing waiting");
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  // It is not counted as waiting for approval, nor as sent, on the reports.
  await page.goto(`${stack.url}/reports`);
  await expect(page.getByText("Follow-ups to approve").locator("..")).toContainText("0");
  await expect(page.getByText("Drafts awaiting approval").locator("..")).toContainText("0");

  // Running chasing again does not draft the same request a second time.
  await page.goto(`${stack.url}/files/${fileId}`);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  expect(await savedDrafts(stack)).toHaveLength(1);
});
