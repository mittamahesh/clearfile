import { expect, test } from "@playwright/test";
import { type FakeMail, startFakeMail } from "./fake-mail";
import { type LiveStack, startLiveStack } from "./live-stack";
import { chasedFile, mailEnv, savedMail, savedMailAudit, signInAs } from "./mail-fixtures";
import { axeViolations, horizontalOverflow, savedDrafts } from "./ops-fixtures";

// Sending a follow-up from a live office, through a scripted stand-in for the mail provider
// (e2e/fake-mail.ts). Its own server, database and provider. It proves the whole path: approve ->
// the provider is asked once -> only then "Sent", and it is still sent after a reload; and that a
// failure, an unknown answer, the test-mode allowlist and a double click all behave. Nothing real
// is in it: the key, the sender and every address are made up, and nothing leaves this machine.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
let mail: FakeMail;
let sentFileId = "";
test.beforeAll(async () => {
  mail = await startFakeMail();
  stack = await startLiveStack({
    env: mailEnv(mail.url, {
      MAIL_ALLOWED_RECIPIENTS: "@agent.example.test, bo@buyer.example.test",
    }),
  });
});
test.afterAll(async () => {
  await stack.close();
  await mail.close();
});
test.beforeEach(() => mail.reset());

const ARI = { name: "Ari Agent", email: "ari@agent.example.test" };
const followUpsOf = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "Follow-ups" });

test("approving sends it once, says who it went to, and it is still sent after a reload", async ({
  page,
}) => {
  const fileId = await chasedFile(page, stack, "1 Send Street, Testville", ARI);
  sentFileId = fileId;
  // The card says plainly that this office is in test mode, and who can be written to.
  const followUps = followUpsOf(page);
  await expect(followUps).toContainText("Test mode: only these addresses can be written to");
  await expect(followUps).toContainText("@agent.example.test");
  await expect(followUps).toContainText("1 waiting for approval");

  await signInAs(page, stack, "manager", `/files/${fileId}`);
  await followUps.getByRole("button", { name: /Approve and send/ }).click();
  await expect(
    page.getByRole("status").filter({ hasText: /Approved and sent to Ari Agent/ }),
  ).toBeVisible();

  // The provider was asked exactly once, with a Bearer key, one bare address and an idempotency key.
  expect(mail.calls).toHaveLength(1);
  const [call] = mail.calls;
  expect(call?.authorization).toBe("Bearer made-up-key-for-tests");
  expect(call?.body.to).toEqual([ARI.email]);
  expect(call?.body.from).toBe("Example Office <orders@example.test>");
  expect(call?.idempotencyKey).toMatch(/^clearfile-/);

  // It says "Sent to ... at ..." only now, and the same after a reload.
  await page.reload();
  await expect(followUps.getByText("Sent", { exact: true })).toBeVisible();
  await expect(followUps).toContainText(`Sent to ${ARI.name} <${ARI.email}> at `);
  await expect(followUps.getByRole("button", { name: /Approve|Send/ })).toHaveCount(0);
  await expect(followUps).toContainText("Nothing waiting");

  // What is kept says the same: sent, with the provider's id, who approved, and the audit trail.
  const [draft] = await savedDrafts(stack);
  expect(draft).toMatchObject({ status: "sent" });
  expect(draft?.sentAt).toBeDefined();
  const [record] = await savedMail(stack);
  expect(record).toMatchObject({ state: "sent", providerId: "fake-mail-1", attempts: 1 });
  expect(record?.idempotencyKey).toBe(call?.idempotencyKey);
  expect(await savedMailAudit(stack)).toEqual(["mail.sending", "mail.sent"]);

  // Running chasing again does not write or send anything more.
  await page.getByRole("button", { name: "Run chasing now" }).click();
  expect(mail.calls).toHaveLength(1);
  await page.reload();
  await expect(followUps).toContainText("Sent to ");
});

test("the sent state passes axe and fits a phone", async ({ page }) => {
  await signInAs(page, stack, "manager", `/files/${sentFileId}`);
  await expect(followUpsOf(page)).toContainText("Sent to ");
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test("a recipient outside the allowlist is refused in plain words and nothing is sent", async ({
  page,
}) => {
  const outsider = { name: "Eve Outsider", email: "eve@elsewhere.example.test" };
  const fileId = await chasedFile(page, stack, "2 Refused Road, Testville", outsider);
  await signInAs(page, stack, "manager", `/files/${fileId}`);
  const followUps = followUpsOf(page);
  await followUps.getByRole("button", { name: /Approve and send/ }).click();
  // The form goes away with the approval, so the follow-up itself says what happened.
  await expect(followUps).toContainText(
    "Not sent. Test mode: only these addresses can be written to",
  );
  expect(mail.calls).toHaveLength(0);

  await page.reload();
  await expect(followUps).toContainText("Not sent");
  await expect(followUps).toContainText("Test mode: only these addresses can be written to");
  await expect(followUps.getByText("Approved, not sent")).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const kept = (await savedMail(stack)).find((m) => m.state === "refused");
  expect(kept).toMatchObject({ state: "refused", attempts: 0 });
  expect(await savedMailAudit(stack)).toContain("mail.refused");
  // Sending it by hand does not get round the rule either.
  await followUps.getByRole("button", { name: "Try sending again" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Test mode/ })).toBeVisible();
  expect(mail.calls).toHaveLength(0);
});

test("a provider failure keeps it approved and unsent, shows why, and a person can try again", async ({
  page,
}) => {
  const bo = { name: "Bo Buyer", email: "bo@buyer.example.test" };
  const fileId = await chasedFile(page, stack, "3 Failing Lane, Testville", bo);
  mail.script({
    status: 422,
    body: { name: "validation_error", message: "The sender is not verified." },
  });
  await signInAs(page, stack, "manager", `/files/${fileId}`);
  const followUps = followUpsOf(page);
  await followUps.getByRole("button", { name: /Approve and send/ }).click();
  await expect(followUps).toContainText(
    "The mail provider did not accept the message: The sender is not verified",
  );
  expect(mail.calls).toHaveLength(1);

  await page.reload();
  await expect(followUps).toContainText("Not sent");
  await expect(followUps).toContainText("The sender is not verified");
  await expect(followUps).not.toContainText("Sent to ");
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const failed = (await savedMail(stack)).find((m) => m.state === "failed");
  expect(failed).toBeDefined();
  const firstKey = mail.calls[0]?.idempotencyKey;

  // A person tries again: it goes, with a new idempotency key, and only then says "Sent".
  await followUps.getByRole("button", { name: "Try sending again" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Sent to Bo Buyer/ })).toBeVisible();
  expect(mail.calls).toHaveLength(2);
  expect(mail.calls[1]?.idempotencyKey).not.toBe(firstKey);
  await page.reload();
  await expect(followUps).toContainText(`Sent to ${bo.name} <${bo.email}> at `);
  expect(await savedMailAudit(stack)).toEqual(expect.arrayContaining(["mail.failed", "mail.sent"]));
});

test("an answer we cannot be sure of says unknown, and is never sent again", async ({ page }) => {
  const ari = { name: "Ari Agent", email: "ari2@agent.example.test" };
  const fileId = await chasedFile(page, stack, "4 Unknown Avenue, Testville", ari);
  mail.script({ status: 503, body: { message: "upstream down" } });
  await signInAs(page, stack, "manager", `/files/${fileId}`);
  const followUps = followUpsOf(page);
  await followUps.getByRole("button", { name: /Approve and send/ }).click();
  await expect(followUps).toContainText("We could not confirm that this was sent");

  await page.reload();
  await expect(followUps).toContainText("Unknown: check the provider");
  await expect(followUps).toContainText("Check the mail provider");
  await expect(followUps).not.toContainText("Sent to ");
  // Nothing offers to send it again, and the record says it is unknown.
  await expect(followUps.getByRole("button", { name: /Send|Try sending|Approve/ })).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const unknown = (await savedMail(stack)).find((m) => m.state === "unknown");
  expect(unknown).toMatchObject({ attempts: 1 });
  expect(mail.calls).toHaveLength(1);
});

test("two people pressing approve at the same moment send it once", async ({ browser }) => {
  const first = await browser.newContext();
  const a = await first.newPage();
  const bo = { name: "Cy Closer", email: "cy@agent.example.test" };
  const fileId = await chasedFile(a, stack, "5 Double Drive, Testville", bo);
  const second = await browser.newContext();
  const b = await second.newPage();
  mail.script({ status: 200, body: { id: "slow-1" }, delayMs: 1500 });
  await signInAs(a, stack, "manager", `/files/${fileId}`);
  await signInAs(b, stack, "closer", `/files/${fileId}`);
  const press = (page: typeof a) =>
    followUpsOf(page)
      .getByRole("button", { name: /Approve and send/ })
      .click();
  await Promise.all([press(a), press(b)]);
  await expect.poll(() => mail.calls.length).toBe(1);
  await a.waitForTimeout(2500);
  expect(mail.calls).toHaveLength(1);
  await a.reload();
  await expect(followUpsOf(a)).toContainText("Sent to ");
  const mine = (await savedMail(stack)).filter((m) => m.state === "sent");
  expect(mine.filter((m) => m.providerId === "slow-1")).toHaveLength(1);
  await first.close();
  await second.close();
});
