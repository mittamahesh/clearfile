import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  CLOSING_DATE,
  freshAddress,
  LENDER_PHONE,
  mainText,
  openRelease,
  personSession,
  typeAFile,
} from "./live-money-fixtures";
import {
  ACCOUNT,
  addLender,
  openFile,
  payoffSection,
  toast,
  typeInstructions,
} from "./live-payoff-fixtures";

// A different bank account that ends in the same four digits is still a change. Made-up numbers only.

test.use({ baseURL: BASE_URL });

/** Ends in 4417 like ACCOUNT, but is another account. */
const SAME_LAST_FOUR = "000999904417";

test("an account that ends the same as the verified one is held as a change, and the same account typed again is not", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "One run is enough: the screen is the same.");
  const address = freshAddress("Cedar", testInfo);
  const cleo = await personSession(browser, testInfo, "closer", "/files/new");
  const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });

  await openFile(cleo.page, fileId);
  await addLender(cleo.page);
  await typeInstructions(cleo.page);
  // The person who typed the instructions cannot make the call: a manager does.
  const max = await personSession(browser, testInfo, "manager", "/money");
  await openRelease(max.page, address);
  await max.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
  await max.page.getByRole("button", { name: "Record the call" }).click();
  await max.page.getByRole("button", { name: "Verify the new instructions" }).click();
  await expect(max.page.getByText(/Verified by phone, \w{3} \d+, \d{4}/).first()).toBeVisible();
  await max.context.close();

  // The very same account, typed again: nothing changes.
  await openFile(cleo.page, fileId);
  const section = payoffSection(cleo.page);
  await typeInstructions(cleo.page, { account: ACCOUNT });
  await expect(toast(cleo.page, "These are the same as the verified instructions")).toBeVisible();
  await expect(section.getByText("Verified by phone", { exact: true })).toBeVisible();
  // The boxes are emptied once saved. Wait for that, or the next entry would be typed into a form
  // that is still being reset.
  await expect(section.getByLabel("Account number")).toHaveValue("");

  // Another account with the same last four digits looks identical on screen, and is held.
  await typeInstructions(cleo.page, { account: SAME_LAST_FOUR });
  await expect(toast(cleo.page, "Saved as a change")).toBeVisible();
  await expect(section.getByText("Change held, needs verifying")).toBeVisible();
  await openRelease(cleo.page, address);
  await expect(cleo.page.getByRole("link", { name: new RegExp(address) })).toContainText("Held");
  await expect(cleo.page.getByRole("button", { name: "Verify the new instructions" })).toHaveCount(
    0,
  );
  const text = await mainText(cleo.page);
  for (const digits of [ACCOUNT, SAME_LAST_FOUR]) expect(text).not.toContain(digits);
  // The compare card says it is another account, though the last four digits look the same.
  const note =
    "Entered again with the same last four digits, but the whole account number is different. It is another account.";
  await expect(
    cleo.page.getByRole("region", { name: "Compare the instructions" }).getByText(note),
  ).toBeVisible();
  await cleo.context.close();
});
