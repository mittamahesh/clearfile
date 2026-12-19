import { expect, type Page, test } from "@playwright/test";
import { gateway, marker, type Scenario } from "./gateway-fixtures";
import {
  chooseFile,
  contractText,
  expectNoLeaks,
  fileIdOf,
  fileRow,
  freshContract,
  LIVE_URL,
  liveSignIn,
  pasteAndRead,
} from "./live-intake-fixtures";
import { contractLines, scanLikePdf, textPdf } from "./pdf-fixtures";

// What the app does when the AI does not give a usable answer, on a live workspace (port 3104)
// whose gateway is scripted (e2e/fake-gateway.ts). Whatever goes wrong, the file and the document
// are kept, they wait for a person in plain words, no value is taken, and no key, address or error
// text reaches the screen.

test.use({ baseURL: LIVE_URL });

const NEW_FILE = "New file (address to confirm)";
const NOTICE = "The document is kept, but nothing was read";
const UNREAD =
  "The AI service did not answer, so none of the values were read. Enter them yourself below, or try again later.";
const UNCHECKED =
  "We could not check that this is a purchase contract, so nothing was read. The file is open with your document attached. Enter the details yourself, or try again.";

/** Everything that must be true after a read that gave nothing usable. */
async function expectKeptForAPerson(
  page: Page,
  what: { message: string; documentName: string; street: string },
): Promise<string> {
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  const id = fileIdOf(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NEW_FILE);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect(page.getByText(what.message)).toBeVisible();
  await expect(page.getByText("0 of 7 values accepted")).toBeVisible();
  for (const label of [/Property address/, /Buyer name/, /Purchase price/, /Closing date/]) {
    await expect(page.getByRole("button", { name: label })).toContainText("Unknown");
  }
  await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
  // No value of the document was used, even though the text is shown beside the values.
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText(what.street);
  await expectNoLeaks(page);

  // The file is kept, and the document waits for a person.
  await page.goto(`/files/${id}`);
  const row = page
    .locator('section[aria-labelledby="docs"] li')
    .filter({ hasText: what.documentName });
  await expect(row).toContainText("Needs a person");
  await expect(row).toContainText(what.message);
  await expect(page.getByText(/Closes Not set yet/)).toBeVisible();
  await expectNoLeaks(page);
  await page.goto("/files");
  await expect(page.getByRole("link", { name: NEW_FILE }).first()).toBeVisible();
  await expectNoLeaks(page);
  return id;
}

const FAILURES: [Scenario, string][] = [
  ["http500", UNCHECKED],
  ["http429", UNCHECKED],
  ["garbage", UNCHECKED],
  ["empty", UNCHECKED],
  ["reset", UNCHECKED],
  ["reads-http500", UNREAD],
  ["reads-http429", UNREAD],
  ["reads-garbage", UNREAD],
  ["reads-empty", UNREAD],
  ["reads-reset", UNREAD],
];

test.describe("a pasted contract when the AI fails", () => {
  for (const [scenario, message] of FAILURES) {
    test(`${scenario}: the file and document are kept for a person, nothing is accepted`, async ({
      page,
    }, testInfo) => {
      // The two answers most likely on a phone are kept on both screens; the rest on desktop.
      test.skip(
        testInfo.project.name === "phone" && !["http500", "reads-garbage"].includes(scenario),
        "Every failure is checked on desktop; two of them on a phone too.",
      );
      const contract = freshContract(scenario.replace("reads-", "r-"), testInfo.project.name);
      await liveSignIn(page);
      await pasteAndRead(page, contractText(contract, [marker(scenario)]));
      await expectKeptForAPerson(page, {
        message,
        documentName: "Pasted text",
        street: contract.street,
      });
    });
  }

  test("the person can still type the value in, and the file takes it", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Checked on desktop.");
    const contract = freshContract("Recover", testInfo.project.name);
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract, [marker("http500")]));
    await expect(page.getByText(NOTICE)).toBeVisible();
    await page.getByRole("button", { name: /Property address/ }).click();
    await page.getByLabel("Type the value").fill(contract.address);
    await page.getByLabel(/Why this value/).fill("Typed from the cover sheet");
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
  });
});

test.describe("an uploaded PDF when the AI fails", () => {
  for (const scenario of ["http500", "http429", "garbage", "reads-empty"] as const) {
    test(`${scenario}: the PDF is kept as a document that needs a person`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name === "phone", "Uploads are checked on desktop.");
      const contract = freshContract(`pdf-${scenario}`.replace("reads-", "r-"), "desktop");
      const name = `failing-${scenario}.pdf`;
      await liveSignIn(page);
      await chooseFile(page, {
        name,
        mimeType: "application/pdf",
        buffer: await textPdf([contractLines(contract, [marker(scenario)])]),
      });
      await expectKeptForAPerson(page, {
        message: scenario.startsWith("reads-") ? UNREAD : UNCHECKED,
        documentName: name,
        street: contract.street,
      });
    });
  }

  test("a scan whose pictures cannot be read is kept, with the plain scan message", async ({
    page,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Scans are checked on desktop.");
    const api = gateway(request);
    await api.setDefault("http500");
    try {
      await liveSignIn(page);
      await chooseFile(page, {
        name: "scan-fails.pdf",
        mimeType: "application/pdf",
        buffer: await scanLikePdf(),
      });
      await expectKeptForAPerson(page, {
        message:
          "The AI service could not read a scanned page, so nothing was read. A person must read this document.",
        documentName: "scan-fails.pdf",
        street: "Scanned Lane",
      });
    } finally {
      await api.reset();
    }
  });
});

test.describe("a slow AI", () => {
  test("a gateway that never answers is given up on after a minute, and the file is kept", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "The wait is checked once, on desktop.");
    test.setTimeout(150_000);
    const contract = freshContract("Hang", testInfo.project.name);
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract, [marker("hang")]));
    // The page says it is reading while it waits.
    await expect(page.getByText(/Reading Pasted text/)).toBeVisible();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/, { timeout: 100_000 });
    await expectKeptForAPerson(page, {
      message: UNCHECKED,
      documentName: "Pasted text",
      street: contract.street,
    });
  });

  test("a file shows up in the list once it is kept", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Checked on desktop.");
    const contract = freshContract("Listed", testInfo.project.name);
    await liveSignIn(page);
    await pasteAndRead(page, contractText(contract, [marker("http500")]));
    await expect(page.getByText(NOTICE)).toBeVisible();
    await page.goto("/files");
    await expect(fileRow(page, NEW_FILE).first()).toContainText("Not set yet");
  });
});
