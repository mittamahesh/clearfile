import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  CLOSING_DATE,
  checksCard,
  freshAddress,
  LENDER_PHONE,
  mainText,
  NAMES,
  openRelease,
  personSession,
  ROUTING_BAD,
  refusal,
  slugOf,
  typeAFile,
} from "./live-money-fixtures";
import {
  ACCOUNT,
  ACCOUNT_CHANGED,
  addLender,
  LENDER,
  openFile,
  payoffSection,
  SOURCE,
  toast,
  typeAmount,
  typeInstructions,
} from "./live-payoff-fixtures";

// The payoff lender, its phone number on file and the payment instructions, entered on the file
// page of a live workspace. Everything is made up. Nothing leaves the machine and nothing moves money.

test.use({ baseURL: BASE_URL });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
/** Digits that must never be on any screen: the whole account number, and its middle. */
const SECRET_DIGITS = [ACCOUNT, ACCOUNT.slice(0, 8), ACCOUNT_CHANGED];

test.describe("entering the payoff details on a file", () => {
  test("a closer's entries put the file on the money gate with the instructions needing verification, and a change after verification is held", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The phone project has its own check.");
    const address = freshAddress("Linden", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });

    // A file with no payoff lender is not on the money gate at all.
    await cleo.page.goto("/money");
    await expect(cleo.page.getByRole("link", { name: new RegExp(address) })).toHaveCount(0);

    await openFile(cleo.page, fileId);
    const section = payoffSection(cleo.page);
    await expect(section.getByText("No payoff lender yet.")).toBeVisible();
    await expect(section.getByText("No payment instructions yet.")).toBeVisible();
    await expect(section.getByText("unknown", { exact: true })).toBeVisible();

    await addLender(cleo.page);
    await expect(toast(cleo.page, `Saved. ${LENDER} is the payoff lender`)).toBeVisible();
    await expect(section.getByText(`Entered by ${NAMES.closer} on`)).toBeVisible();
    await expect(section.getByText(`Source: ${SOURCE}.`)).toBeVisible();
    await expect(section.getByText(LENDER_PHONE).first()).toBeVisible();

    await typeAmount(cleo.page, "$184,206.07");
    await expect(section.getByText("$184,206.07", { exact: true })).toBeVisible();

    await typeInstructions(cleo.page, { phone: "555-010-0999" });
    await expect(toast(cleo.page, "These instructions are not verified yet")).toBeVisible();
    await expect(section.getByText("Needs verifying", { exact: true })).toBeVisible();
    await expect(section.getByText("•••••2461")).toBeVisible();
    await expect(section.getByText("•••4417")).toBeVisible();
    await expect(section.getByText(`Typed in by ${NAMES.closer} on`)).toBeVisible();
    await expect(section.getByText(/never used to check a call/)).toBeVisible();
    // The numbers boxes were emptied once saved, and the whole account number is nowhere.
    await expect(section.getByLabel("Account number")).toHaveValue("");
    await expect(section.getByLabel("Routing number")).toHaveValue("");
    const page = await mainText(cleo.page);
    for (const digits of SECRET_DIGITS) expect(page).not.toContain(digits);

    // Now the file is on the money gate, held, with the new account waiting for a phone check.
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByRole("link", { name: new RegExp(address) })).toContainText("Held");
    const compare = cleo.page.getByRole("region", { name: "Compare the instructions" });
    await expect(compare).toContainText("None verified");
    await expect(compare).toContainText("•••4417");
    await expect(compare).toContainText("•••••2461");
    await expect(checksCard(cleo.page).getByText("Held").first()).toBeVisible();
    expect(await mainText(cleo.page)).not.toContain(ACCOUNT);

    // Cleo typed in the lender's number and the instructions, so her call does not count, whatever
    // number she dials, and the screen says why in plain words.
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(
      refusal(cleo.page, "You entered the phone number on file or the payment instructions"),
    ).toBeVisible();
    await expect(
      cleo.page.getByRole("button", { name: "Verify the new instructions" }),
    ).toHaveCount(0);
    // Another person's call counts only if it is to a number on file: the phone typed on the
    // instructions is not one.
    const max = await personSession(browser, testInfo, "manager", "/money");
    await openRelease(max.page, address);
    await max.page.getByLabel("Number you dialled").fill("555-010-0999");
    await max.page.getByRole("button", { name: "Record the call" }).click();
    await expect(refusal(max.page, "does not count yet")).toBeVisible();
    await max.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await max.page.getByRole("button", { name: "Record the call" }).click();
    await max.page.getByRole("button", { name: "Verify the new instructions" }).click();
    await expect(max.page.getByText(/Verified by phone, \w{3} \d+, \d{4}/).first()).toBeVisible();
    await max.context.close();
    await openRelease(cleo.page, address);

    // The account changes on the file page. It takes the same path: held until a new phone check.
    await openFile(cleo.page, fileId);
    await expect(section.getByText("Verified by phone", { exact: true })).toBeVisible();
    await typeInstructions(cleo.page, { account: ACCOUNT_CHANGED });
    await expect(toast(cleo.page, "Saved as a change")).toBeVisible();
    await expect(section.getByText("Change held, needs verifying")).toBeVisible();
    await openRelease(cleo.page, address);
    const changed = cleo.page.getByRole("region", { name: "Compare the instructions" });
    await expect(changed).toContainText("•••4417");
    await expect(changed).toContainText("•••8888");
    await expect(cleo.page.getByRole("link", { name: new RegExp(address) })).toContainText("Held");
    await expect(
      cleo.page.getByRole("button", { name: "Verify the new instructions" }),
    ).toHaveCount(0);
    for (const digits of SECRET_DIGITS) expect(await mainText(cleo.page)).not.toContain(digits);

    // Each entry is on the file's audit trail, with who entered it and never the whole account.
    await cleo.page.goto(`/files/${fileId}`);
    const activity = cleo.page.getByRole("region", { name: "Activity" });
    const row = (text: string | RegExp) =>
      activity.getByRole("listitem").filter({ hasText: NAMES.closer }).filter({ hasText: text });
    await expect(row(`Payoff lender: ${LENDER}, phone ${LENDER_PHONE}`)).toHaveCount(1);
    await expect(row("Payoff amount: $184,206.07 (entered by")).toHaveCount(1);
    await expect(row("account ending 4417; waiting for a phone check")).toHaveCount(1);
    await expect(row("account ending 8888; a change from the verified account")).toHaveCount(1);
    expect(await activity.innerText()).not.toContain("0123454417");
    await cleo.context.close();
  });

  test("a processor can see the details but has no way to enter them (the server refuses a forced save too: payoff-actions.test.ts)", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same on every screen size.");
    const address = freshAddress("Alder", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const pat = await personSession(browser, testInfo, "processor");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await openFile(cleo.page, fileId);
    await addLender(cleo.page);
    await expect(toast(cleo.page, "is the payoff lender")).toBeVisible();

    await openFile(pat.page, fileId);
    const section = payoffSection(pat.page);
    await expect(section.getByText("Only a closer or a manager can add or change")).toBeVisible();
    await expect(section.getByText(LENDER).first()).toBeVisible();
    await expect(section.getByRole("form")).toHaveCount(0);
    await expect(section.getByRole("button")).toHaveCount(0);

    for (const session of [cleo, pat]) await session.context.close();
  });

  test("a wrong routing number or account number is explained beside its box, and nothing is saved", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same on every screen size.");
    const address = freshAddress("Birch", testInfo);
    const max = await personSession(browser, testInfo, "manager", "/files/new");
    const fileId = await typeAFile(max.page, { address, closingDate: CLOSING_DATE });
    await openFile(max.page, fileId);
    const section = payoffSection(max.page);

    await typeInstructions(max.page, { routing: ROUTING_BAD, account: "12ab" });
    await expect(section.getByText(/not a valid routing number/)).toBeVisible();
    await expect(section.getByText("The account number is digits only.")).toBeVisible();
    await expect(section.getByRole("alert")).toContainText("Check the details marked below.");
    await expect(section.getByText("No payment instructions yet.")).toBeVisible();
    for (const text of await section.getByRole("alert").allInnerTexts()) {
      expect(text).not.toContain(ROUTING_BAD);
    }
    const results = await new AxeBuilder({ page: max.page }).withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => `errors shown: ${v.id}`)).toEqual([]);
    // A zero amount is refused. An empty one is kept as unknown, never zero.
    await typeAmount(max.page, "0");
    await expect(section.getByText("The payoff cannot be zero.")).toBeVisible();
    await typeAmount(max.page, "");
    await expect(toast(max.page, "The payoff amount is unknown.")).toBeVisible();
    await expect(section.getByText("unknown", { exact: true })).toBeVisible();
    expect(await mainText(max.page)).not.toContain("$0.00");
    // A phone number with too few digits is not accepted as the number on file.
    await addLender(max.page, "555-0100");
    await expect(section.getByText(/needs 10 to 15 digits/)).toBeVisible();
    await expect(section.getByText("No payoff lender yet.")).toBeVisible();
    await max.context.close();
  });

  test("details entered here are kept when the typed details of the file are changed", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same on every screen size.");
    const address = freshAddress("Cedar", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await openFile(cleo.page, fileId);
    await addLender(cleo.page);
    await expect(toast(cleo.page, "is the payoff lender")).toBeVisible();

    await cleo.page.goto(`/files/new?file=${fileId}`);
    await cleo.page.waitForLoadState("networkidle");
    await cleo.page.getByLabel("Buyer").fill("Bea B. Example");
    await cleo.page.getByRole("button", { name: "Save details" }).click();
    await expect(toast(cleo.page, "Saved. Everything here was entered by you.")).toBeVisible();

    await openFile(cleo.page, fileId);
    await expect(payoffSection(cleo.page).getByText(LENDER).first()).toBeVisible();
    await expect(payoffSection(cleo.page).getByText(LENDER_PHONE).first()).toBeVisible();
    await cleo.page.goto(`/money?file=${slugOf(address)}`);
    await expect(cleo.page.getByRole("heading", { level: 2, name: address })).toBeVisible();
    await cleo.context.close();
  });
});

test.describe("on a phone", () => {
  test("the section fits 390px, its boxes and buttons are touch sized, and it has no accessibility violations", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    const address = freshAddress("Dogwood", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await openFile(cleo.page, fileId);
    await addLender(cleo.page);
    await expect(toast(cleo.page, "is the payoff lender")).toBeVisible();
    await typeInstructions(cleo.page);
    await expect(toast(cleo.page, "not verified yet")).toBeVisible();

    const { page } = cleo;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    const section = payoffSection(page);
    for (const control of await section.locator("input:not([type=hidden]), button").all()) {
      expect((await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await cleo.context.close();
  });
});
