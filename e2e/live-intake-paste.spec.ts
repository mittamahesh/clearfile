import { expect, type Page, test } from "@playwright/test";
import { marker } from "./gateway-fixtures";
import {
  contractText,
  fileIdOf,
  freshContract,
  LIVE_URL,
  liveSignIn,
  pasteAndRead,
} from "./live-intake-fixtures";

// New file from pasted contract text on a live workspace (port 3104). The AI is the scripted
// gateway (e2e/fake-gateway.ts), so every answer is chosen here. The contracts are made up.

test.use({ baseURL: LIVE_URL });

const NEW_FILE = "New file (address to confirm)";

const value = (page: Page, label: RegExp) => page.getByRole("button", { name: label });
const start = (page: Page) => page.getByRole("button", { name: "Confirm and start file" });

test.describe("a good read", () => {
  test("every value comes with its quote and page, and the file takes them", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Quoted", testInfo.project.name);
    const [first, ...rest] = contractText(contract).split("\n");
    // Page 1 has the parties and the price; page 2 has the dates, as a form feed in a copy would.
    const pageOne = [first, ...rest.slice(0, 4)].join("\n");
    const pageTwo = rest.slice(4).join("\n");
    await liveSignIn(page);
    await pasteAndRead(page, `${pageOne}\f${pageTwo}`);
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
    await expect(page.getByText("7 of 7 values accepted")).toBeVisible();

    const expected: [RegExp, string, string][] = [
      [/Property address/, `Page 1: “Property address: ${contract.address}”`, contract.address],
      [/Buyer name/, `Page 1: “Buyer: ${contract.buyer}”`, contract.buyer],
      [/Seller name/, `Page 1: “Seller: ${contract.seller}”`, contract.seller],
      [/Purchase price/, `Page 1: “Purchase price: ${contract.price}”`, "$389,500.00"],
      [/Earnest money/, `Page 2: “Earnest money: ${contract.earnest}”`, "$5,000.00"],
      [/Contract date/, `Page 2: “Contract date: ${contract.contractDate}”`, "Dec 1, 2026"],
      [/Closing date/, `Page 2: “Closing date: ${contract.closing}”`, "Jan 29, 2027"],
    ];
    for (const [label, quote, shown] of expected) {
      await value(page, label).click();
      await expect(page.getByText(quote, { exact: true })).toBeVisible();
      await expect(value(page, label)).toContainText(shown);
      await expect(value(page, label)).toContainText("Accepted");
      await expect(value(page, label)).toContainText("3 of 3 reads agree");
    }

    // Starting the file puts what was read on the file, and nothing else.
    await expect(start(page)).toBeEnabled();
    await start(page).click();
    const id = fileIdOf(page);
    await expect(page).toHaveURL(new RegExp(`/files/${id}$`));
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(contract.address);
    await expect(
      page.getByText(/Buyer Priya Natarajan · Seller Marguerite Oyelaran/),
    ).toBeVisible();
    await expect(page.getByText(/Closes Fri, Jan 29/)).toBeVisible();
    await expect(page.getByText("No checklist yet")).toHaveCount(0);
    await expect(page.getByText("Pasted text").first()).toBeVisible();
    // The contract's date was applied, so there is nothing to compare, and no stand-in date shows.
    await expect(page.getByText(/2099/)).toHaveCount(0);
    await expect(page.getByText(/says Jan 29, 2027 but the file says/)).toHaveCount(0);
    // The audit trail says the contract gave these values, with no person claiming them.
    await expect(
      page.getByText(/address .*, buyer Priya Natarajan, seller Marguerite Oyelaran/),
    ).toBeVisible();
  });

  test("a document with no address gives a file that is still 'address to confirm' and cannot start", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Nameless", testInfo.project.name);
    const text = contractText(contract)
      .split("\n")
      .filter((line) => !line.startsWith("Property address"))
      .join("\n");
    await liveSignIn(page);
    await pasteAndRead(page, text);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NEW_FILE);
    await expect(value(page, /Property address/)).toContainText("Unknown");
    await expect(page.getByText("Choose a value for property address to continue.")).toBeVisible();
    await expect(start(page)).toBeDisabled();
    await page.goto("/files");
    await expect(page.getByRole("link", { name: NEW_FILE }).first()).toBeVisible();
  });
});

test.describe("what the reads leave unknown", () => {
  test("a value the document does not give waits for a person, who settles it, and then the file starts", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Partial", testInfo.project.name);
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract, [marker("partial")]));
    await expect(page.getByText("5 of 7 values accepted")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
    await expect(value(page, /Seller name/)).toContainText("Unknown");
    await expect(value(page, /Closing date/)).toContainText("Unknown");
    await expect(
      page.getByText("Choose a value for seller name and closing date to continue."),
    ).toBeVisible();
    await expect(start(page)).toBeDisabled();

    await value(page, /Seller name/).click();
    await page.getByLabel("Type the value").fill("Marguerite Oyelaran");
    await page.getByLabel(/Why this value/).fill("Read from the signature page");
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(value(page, /Seller name/)).toContainText("Marguerite Oyelaran");
    await expect(start(page)).toBeDisabled();

    await value(page, /Closing date/).click();
    await page.getByLabel("Or type the value").fill("2027-01-29");
    await page.getByLabel(/Why this value/).fill("Confirmed with the agent");
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(value(page, /Closing date/)).toContainText("Jan 29, 2027");
    await expect(start(page)).toBeEnabled();
    await start(page).click();
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(contract.address);
    await expect(page.getByText(/Closes Fri, Jan 29/)).toBeVisible();
    await expect(page.getByText(/Seller Marguerite Oyelaran/)).toBeVisible();
  });

  test("reads that disagree on the price are not averaged or picked: a person decides", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Disagree", testInfo.project.name);
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract, [marker("disagree")]));
    await expect(page.getByText("6 of 7 values accepted")).toBeVisible();
    await expect(value(page, /Purchase price/)).toContainText("Unknown");
    await value(page, /Purchase price/).click();
    await expect(page.getByText("The reads disagree.")).toBeVisible();
    await expect(start(page)).toBeDisabled();
  });
});

test.describe("a value is only taken when its quote is really in the document", () => {
  for (const [scenario, why, unsettled] of [
    ["hallucinated-quote", "the quote is not on the cited page", 7],
    ["wrong-page", "the quote is not on the cited page", 7],
    ["wrong-value", "the quote does not prove this value for this field", 2],
  ] as const) {
    test(`${scenario}: the value is refused and shown as not trusted`, async ({
      page,
    }, testInfo) => {
      const contract = freshContract(scenario.slice(0, 5), testInfo.project.name);
      await liveSignIn(page);
      await pasteAndRead(page, contractText(contract, [marker(scenario)]));
      await expect(page.getByText(`${7 - unsettled} of 7 values accepted`)).toBeVisible();
      // The address is never taken from a quote that does not prove it.
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NEW_FILE);
      await value(page, /Property address/).click();
      await expect(page.getByText(`The value could not be verified: ${why}.`)).toBeVisible();
      await expect(page.getByText(`not trusted: ${why}`).first()).toBeVisible();
      await expect(start(page)).toBeDisabled();
      // And the file page agrees: nothing from the refused read became a fact.
      await page.goto(`/files/${fileIdOf(page)}`);
      await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(NEW_FILE);
      // The date was proven, so it is taken; the refused address and price were not.
      await expect(
        page.getByText(scenario === "wrong-value" ? /Closes Fri, Jan 29/ : /Closes Not set yet/),
      ).toBeVisible();
    });
  }
});
