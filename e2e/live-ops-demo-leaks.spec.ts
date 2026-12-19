import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import { signInOn } from "./ops-fixtures";

// A live office must not offer the demo's tools or describe itself as a demo. Its own server and
// database. Everything is made up.

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

test("Settings does not offer to start a demo over or say the office lives in memory", async ({
  page,
}) => {
  await signInOn(page, stack, "manager", "/settings");
  await expect(page.getByRole("button", { name: "Start the demo over" })).toHaveCount(0);
  await expect(page.getByText("Demo workspace")).toHaveCount(0);
  await expect(page.getByText("lives in memory")).toHaveCount(0);
  // The other settings are all still there.
  await expect(page.getByRole("heading", { level: 2, name: "Appearance" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Rules in force" })).toBeVisible();
});

test("the Inbox does not offer demo emails to arrive, and its empty state does not point at them", async ({
  page,
}) => {
  await signInOn(page, stack, "manager", "/inbox");
  await expect(page.getByRole("button", { name: /Simulate inbound/ })).toHaveCount(0);
  await expect(page.getByText("emails waiting to arrive")).toHaveCount(0);
  await expect(page.getByText("No email yet")).toBeVisible();
  await expect(page.getByText(/Simulate inbound|demo email/)).toHaveCount(0);
});
