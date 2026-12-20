import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { gateway } from "./gateway-fixtures";
import {
  expectNoLeaks,
  fileIdOf,
  freshContract,
  freshStreet,
  LIVE_URL,
  liveSignIn,
  openNewFile,
} from "./live-intake-fixtures";
import { contractLines, textPdf } from "./pdf-fixtures";

// "Drop everything" on a live workspace (port 3104), read through the scripted gateway. Every PDF is
// built here from made-up lines. Nothing leaves the machine and nothing is sent to anyone.

test.use({ baseURL: LIVE_URL });

const PDF = "application/pdf";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const dropInput = (page: Page) => page.locator('input[type="file"][multiple]');
const summary = (page: Page) =>
  page.getByRole("region", { name: "What was read from your documents" });

const PAYOFF = (marker: string) => [
  "Synthetic payoff letter, made up for tests",
  marker,
  "Loan number: EX-0001",
  "Total payoff amount: $212,400.18",
  "Per diem interest: $38.42",
  "This payoff is good through February 10, 2027.",
  "Pay to: Example Mortgage Servicing",
  "ABA routing number: 135792461",
  "Account ending: 9082",
];
const HOA = (marker: string) => [
  "Synthetic HOA statement, made up for tests",
  marker,
  "Regular monthly assessment: $54.19",
  "Total balance due: $108.38",
  "Pay to: Example Ridge Homeowners Association",
];
const MENU = (marker: string) => ["Synthetic cafe menu, made up for tests", marker, "Soup: tomato"];

const answer = (value: string, quote: string, page = 1) => ({ value, quote, page });

/** Registers what the scripted gateway says about each made-up document, under names for this run. */
async function teach(page: Page, project: string) {
  const names = {
    payoff: `drop-payoff-${project}`,
    hoa: `drop-hoa-${project}`,
    menu: `drop-menu-${project}`,
  };
  const api = gateway(page.request);
  await api.script(names.payoff, {
    kind: "payoff-letter",
    fields: {
      payoff_amount: answer("212400.18", "Total payoff amount: $212,400.18"),
      per_diem: answer("38.42", "Per diem interest: $38.42"),
      good_through_date: answer("2027-02-10", "This payoff is good through February 10, 2027."),
      payee_name: answer("Example Mortgage Servicing", "Pay to: Example Mortgage Servicing"),
      routing_number: answer("135792461", "ABA routing number: 135792461"),
      account_last_four: answer("9082", "Account ending: 9082"),
      loan_number: answer("EX-0001", "Loan number: EX-0001"),
    },
  });
  await api.script(names.hoa, {
    kind: "hoa-statement",
    fields: {
      monthly_dues: answer("54.19", "Regular monthly assessment: $54.19"),
      assessment_frequency: answer("monthly", "Regular monthly assessment: $54.19"),
      balance_due: answer("108.38", "Total balance due: $108.38"),
      payee_name: answer(
        "Example Ridge Homeowners Association",
        "Pay to: Example Ridge Homeowners Association",
      ),
    },
  });
  await api.script(names.menu, { kind: "other", fields: {} });
  return {
    payoff: await textPdf([PAYOFF(`[[fake-ai:${names.payoff}]]`)]),
    hoa: await textPdf([HOA(`[[fake-ai:${names.hoa}]]`)]),
    menu: await textPdf([MENU(`[[fake-ai:${names.menu}]]`)]),
  };
}

const file = (name: string, buffer: Buffer) => ({ name, mimeType: PDF, buffer });

async function noViolations(page: Page): Promise<void> {
  // The page title streams in after the body; audit only once it is there.
  await expect(page).toHaveTitle(/Clearfile/);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
}

test.describe("drop the whole stack on New file", () => {
  test("a contract, a payoff letter and an HOA statement make the file, and starting it ticks what is clear", async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name;
    const contract = freshContract("Drop", project);
    const pdfs = await teach(page, project);
    await liveSignIn(page);
    await openNewFile(page);
    await noViolations(page);

    await dropInput(page).setInputFiles([
      file("payoff.pdf", pdfs.payoff),
      file("hoa.pdf", pdfs.hoa),
      file("purchase-contract.pdf", await textPdf([contractLines(contract)])),
    ]);
    // The contract made the file, and the page is the file's own screen.
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);

    // Each document says what it is, how many pages, and what was read.
    const rows = summary(page).getByRole("list", { name: "Documents read" }).getByRole("listitem");
    const payoff = rows.filter({ hasText: "payoff.pdf" });
    await expect(payoff).toContainText("Payoff letter");
    await expect(payoff).toContainText("1 page");
    await expect(payoff).toContainText("7 of 7 values read");
    await expect(rows.filter({ hasText: "hoa.pdf" })).toContainText("HOA statement");
    await expect(rows.filter({ hasText: "hoa.pdf" })).toContainText("4 of 4 values read");
    await expect(rows.filter({ hasText: "purchase-contract.pdf" })).toContainText(
      "Purchase contract",
    );

    // The checklist says what will tick, and why the payoff item is missing: the lender and the
    // phone to call back are typed by a person.
    await expect(summary(page)).toContainText("Ready");
    await expect(summary(page)).toContainText("no payoff lender");

    // The contract's values keep their quote and page.
    await page.getByRole("button", { name: /Purchase price/ }).click();
    await expect(
      page.getByText(`Page 1: “Purchase price: ${contract.price}”`, { exact: true }),
    ).toBeVisible();
    await noViolations(page);
    await expectNoLeaks(page);

    // One click starts the file, and the requirements the documents settle are ticked.
    await page.getByRole("button", { name: "Confirm and start file" }).click();
    await expect(page).toHaveURL(/\/files\/file-new-[^/?]+$/);
    const requirements = page.locator('section[aria-labelledby="req"]');
    const done = (label: string) =>
      requirements.locator("li").filter({ hasText: label }).getByText("Done", { exact: true });
    await expect(done("Fully signed purchase contract")).toBeVisible();
    await expect(done("HOA payoff and status letter")).toBeVisible();
    await expect(
      requirements.locator("li").filter({ hasText: "Title commitment" }).getByText("Done"),
    ).toHaveCount(0);

    // The documents name two contacts. Nothing is saved until a person confirms.
    const named = page.getByRole("region", { name: "What was read from your documents" });
    await expect(named).toContainText("Example Mortgage Servicing");
    await expect(page.getByRole("region", { name: "Contacts" })).toContainText("No contacts yet.");
    await named
      .getByLabel("Email address for Example Mortgage Servicing")
      .fill("payoffs@example.test");
    await named.getByRole("button", { name: /Confirm payoff lender/ }).click();
    await expect(
      page.getByRole("region", { name: "Contacts" }).getByText("payoffs@example.test"),
    ).toBeVisible();
    await noViolations(page);
    await expectNoLeaks(page);
  });

  test("a document nobody can place goes to a person, and nothing is guessed from it", async ({
    page,
    request,
  }, testInfo) => {
    const project = testInfo.project.name;
    const contract = freshContract("Unknown", project);
    const pdfs = await teach(page, project);
    await liveSignIn(page);
    await openNewFile(page);
    const before = (await gateway(request).calls()).length;
    await dropInput(page).setInputFiles([
      file("purchase-contract.pdf", await textPdf([contractLines(contract)])),
      file("menu.pdf", pdfs.menu),
    ]);
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    const row = summary(page)
      .getByRole("list", { name: "Documents read" })
      .getByRole("listitem")
      .filter({ hasText: "menu.pdf" });
    await expect(row).toContainText("Kind not known");
    await expect(row).toContainText("Needs a person");
    await expect(row).toContainText("could not tell what kind of document this is");
    // Only the type check ran on it: no value of the menu was ever read.
    const calls = (await gateway(request).calls()).slice(before);
    expect(calls.filter((c) => c.type === "read")).toHaveLength(3);
    expect(calls.filter((c) => c.type === "kind-check")).toHaveLength(2);
    // It is on the file, with a queue item for a person.
    await page.goto(`/files/${fileIdOf(page)}`);
    await expect(
      page.locator('section[aria-labelledby="docs"] li').filter({ hasText: "menu.pdf" }),
    ).toContainText("Needs a person");
    await noViolations(page);
    await expectNoLeaks(page);
  });

  test("with no contract in the stack, the person types only the address and the rest lands on it", async ({
    page,
    request,
  }, testInfo) => {
    const project = testInfo.project.name;
    const address = `${freshStreet("NoContract", project)}, Round Rock, TX 78664`;
    const pdfs = await teach(page, project);
    await liveSignIn(page);
    await openNewFile(page);
    const filesBefore = async () => {
      await page.goto("/files");
      await page.waitForLoadState("networkidle");
      return page.getByRole("link", { name: address }).count();
    };
    expect(await filesBefore()).toBe(0);
    await openNewFile(page);
    await dropInput(page).setInputFiles([
      file("payoff.pdf", pdfs.payoff),
      file("hoa.pdf", pdfs.hoa),
    ]);
    // Nothing was read and no file was made: both wait, with the reason in plain words.
    await expect(page.getByText("Waiting for a file to put it on.")).toHaveCount(2);
    const prompt = page.getByRole("form", { name: "Address for these documents" });
    await expect(prompt).toBeVisible();
    const reads = (await gateway(request).calls()).filter((c) => c.type === "read").length;
    await noViolations(page);

    await prompt.getByLabel("Property address").fill(address);
    await prompt.getByRole("button", { name: "Open the file" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(address);
    const rows = summary(page).getByRole("list", { name: "Documents read" }).getByRole("listitem");
    await expect(rows.filter({ hasText: "payoff.pdf" })).toContainText("Payoff letter");
    await expect(rows.filter({ hasText: "hoa.pdf" })).toContainText("HOA statement");
    // They were read now, once each (three reads apiece), not before.
    const after = (await gateway(request).calls()).filter((c) => c.type === "read").length;
    expect(after - reads).toBe(6);
    // The state came from the address, and everything else is still unknown, for the person to add.
    await expect(page.getByRole("status").filter({ hasText: "add the buyer" })).toBeVisible();
    await noViolations(page);
    await expectNoLeaks(page);
  });

  test("a file over 4 MB is turned away with what to do, before anything is sent", async ({
    page,
    request,
  }) => {
    await liveSignIn(page);
    await openNewFile(page);
    const calls = (await gateway(request).calls()).length;
    await dropInput(page).setInputFiles([
      file("big.pdf", Buffer.alloc(4 * 1024 * 1024 + 1)),
      { name: "notes.docx", mimeType: "application/msword", buffer: Buffer.from("word") },
    ]);
    const list = page.getByRole("list", { name: "Documents being read" });
    await expect(list).toContainText(
      "That file is too big for this server. Use a PDF under 4 MB for now.",
    );
    await expect(list).toContainText("Split it into smaller PDFs or compress it");
    await expect(list).toContainText("Word files are not read yet.");
    await expect(page).toHaveURL(/\/files\/new$/);
    expect((await gateway(request).calls()).length).toBe(calls);
    await expectNoLeaks(page);
  });
});

test.describe("drop more documents on a file", () => {
  test("a stack dropped on a started file is read and the requirements it settles tick at once", async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name;
    const contract = freshContract("OnFile", project);
    const pdfs = await teach(page, project);
    await liveSignIn(page);
    await openNewFile(page);
    await dropInput(page).setInputFiles([
      file("purchase-contract.pdf", await textPdf([contractLines(contract)])),
    ]);
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await page.getByRole("button", { name: "Confirm and start file" }).click();
    await expect(page).toHaveURL(/\/files\/file-new-[^/?]+$/);
    const requirements = page.locator('section[aria-labelledby="req"]');
    const hoa = requirements.locator("li").filter({ hasText: "HOA payoff and status letter" });
    await expect(hoa).not.toContainText("Done");

    await dropInput(page).setInputFiles([file("hoa.pdf", pdfs.hoa), file("menu.pdf", pdfs.menu)]);
    await expect(hoa).toContainText("Done");
    await expect(
      page.locator('section[aria-labelledby="docs"] li').filter({ hasText: "menu.pdf" }),
    ).toContainText("Needs a person");
    await noViolations(page);
    await expectNoLeaks(page);
  });
});
