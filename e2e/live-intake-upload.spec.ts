import { expect, type Page, test } from "@playwright/test";
import { gateway, marker } from "./gateway-fixtures";
import {
  chooseFile,
  contractText,
  expectNoLeaks,
  fileIdOf,
  freshContract,
  LIVE_URL,
  liveSignIn,
  openNewFile,
} from "./live-intake-fixtures";
import { contractLines, scanLikePdf, textPdf } from "./pdf-fixtures";

// New file from an uploaded PDF on a live workspace (port 3104), read through the scripted gateway.
// Every PDF is built here from made-up lines.

test.use({ baseURL: LIVE_URL });

const NEW_FILE = "New file (address to confirm)";
const PDF = "application/pdf";
const value = (page: Page, label: RegExp) => page.getByRole("button", { name: label });
const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

test.describe("a PDF with text", () => {
  test("is read like pasted text: every value with its quote and page", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Upload", testInfo.project.name);
    const lines = contractLines(contract);
    const pdf = await textPdf([lines.slice(0, 5), lines.slice(5)]);
    await liveSignIn(page);
    await chooseFile(page, {
      name: `upload-${testInfo.project.name}.pdf`,
      mimeType: PDF,
      buffer: pdf,
    });
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
    await expect(page.getByText("7 of 7 values accepted")).toBeVisible();
    await value(page, /Purchase price/).click();
    await expect(
      page.getByText(`Page 1: \u201cPurchase price: ${contract.price}\u201d`, { exact: true }),
    ).toBeVisible();
    await value(page, /Closing date/).click();
    await expect(
      page.getByText(`Page 2: \u201cClosing date: ${contract.closing}\u201d`, { exact: true }),
    ).toBeVisible();
    // The document is on the file under the name it came with.
    await page.goto(`/files/${fileIdOf(page)}`);
    const row = page.locator('section[aria-labelledby="docs"] li').filter({
      hasText: `upload-${testInfo.project.name}.pdf`,
    });
    await expect(row).toContainText("2 pages");
    await expect(row).not.toContainText("Needs a person");
  });

  test("a model that says it is another kind of document reads nothing, and the file waits for a person", async ({
    page,
  }, testInfo) => {
    const contract = freshContract("Kind", testInfo.project.name);
    const pdf = await textPdf([contractLines(contract, [marker("wrong-kind")])]);
    await liveSignIn(page);
    await chooseFile(page, { name: "form.pdf", mimeType: PDF, buffer: pdf });
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NEW_FILE);
    await expect(page.getByText("This does not look like a purchase contract")).toBeVisible();
    await expect(value(page, /Property address/)).toContainText("Unknown");
    await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
  });
});

test.describe("a scanned PDF", () => {
  test("is read from pictures, and nothing read from a picture is taken without a person", async ({
    page,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "The scan path is checked on desktop.");
    const api = gateway(request);
    const before = (await api.calls()).length;
    await liveSignIn(page);
    await chooseFile(page, { name: "scan.pdf", mimeType: PDF, buffer: await scanLikePdf() });
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    // Two transcriptions of the one page, then the type check and the three reads of the transcript.
    const calls = (await api.calls()).slice(before).map((c) => c.type);
    expect(calls.filter((type) => type === "scan")).toHaveLength(2);
    expect(calls.filter((type) => type === "read")).toHaveLength(3);
    // Everything that could be read is a candidate only: nothing is accepted from a scan.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NEW_FILE);
    await expect(page.getByText("0 of 7 values accepted")).toBeVisible();
    await expect(page.getByText("Needs a person").first()).toBeVisible();
    await value(page, /Property address/).click();
    await expect(page.getByText(/14 Scanned Lane/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
    await expectNoLeaks(page);
  });
});

test.describe("files that cannot be read", () => {
  async function filesBeforeAndAfter(page: Page, action: () => Promise<void>): Promise<void> {
    const count = async () => {
      await page.goto("/files");
      await page.waitForLoadState("networkidle");
      return page.getByRole("link", { name: NEW_FILE }).count();
    };
    const before = await count();
    await openNewFile(page);
    await action();
    expect(await count(), "a file was left behind").toBe(before);
  }

  test("a PDF over 4 MB gets the plain 'too big' message and leaves nothing behind", async ({
    page,
    request,
  }) => {
    await liveSignIn(page);
    const calls = (await gateway(request).calls()).length;
    await filesBeforeAndAfter(page, async () => {
      await page.locator('input[type="file"]:not([multiple])').setInputFiles({
        name: "big.pdf",
        mimeType: PDF,
        buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
      });
      await expect(
        alertWith(page, "That file is too big for this server. Use a PDF under 4 MB for now."),
      ).toBeVisible();
    });
    expect((await gateway(request).calls()).length).toBe(calls);
  });

  for (const [name, mimeType, message] of [
    [
      "deal.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Word files are not read yet.",
    ],
    ["deal.doc", "application/msword", "Word files are not read yet."],
    ["photo.jpg", "image/jpeg", "Photos are not read yet."],
    ["photo.png", "image/png", "Photos are not read yet."],
  ] as const) {
    test(`${name} gets a plain 'not read yet' message, nothing is sent to the AI and no file is made`, async ({
      page,
      request,
    }) => {
      await liveSignIn(page);
      const calls = (await gateway(request).calls()).length;
      await filesBeforeAndAfter(page, async () => {
        await page.locator('input[type="file"]:not([multiple])').setInputFiles({
          name,
          mimeType,
          buffer: Buffer.from("not really that kind of file"),
        });
        await expect(alertWith(page, message)).toBeVisible();
        await expectNoLeaks(page);
      });
      expect((await gateway(request).calls()).length).toBe(calls);
    });
  }

  test("text with a .pdf name, and a damaged PDF, are refused by what they hold", async ({
    page,
  }) => {
    await liveSignIn(page);
    await filesBeforeAndAfter(page, async () => {
      await page.locator('input[type="file"]:not([multiple])').setInputFiles({
        name: "contract.pdf",
        mimeType: PDF,
        buffer: Buffer.from("This is plain text with a PDF name."),
      });
      await expect(alertWith(page, "Only PDF files can be read.")).toBeVisible();
      await page.getByRole("button", { name: "Type the details" }).count();
    });
    await filesBeforeAndAfter(page, async () => {
      await page.locator('input[type="file"]:not([multiple])').setInputFiles({
        name: "broken.pdf",
        mimeType: PDF,
        buffer: Buffer.from("%PDF-1.7\nthis is not a real PDF"),
      });
      await expect(
        alertWith(page, "The file is not a valid PDF, or it is damaged. Ask for a fresh copy."),
      ).toBeVisible();
      await expectNoLeaks(page);
    });
  });
});

test.describe("the same document twice, and odd names", () => {
  test("uploading the same contract twice makes two separate files, each with its own document", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Duplicates are checked on desktop.");
    const contract = freshContract("Twice", testInfo.project.name);
    const buffer = await textPdf([contractLines(contract)]);
    await liveSignIn(page);
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      await chooseFile(page, { name: "same.pdf", mimeType: PDF, buffer });
      await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
      await expect(page.getByText("7 of 7 values accepted")).toBeVisible();
      ids.push(fileIdOf(page));
    }
    expect(new Set(ids).size).toBe(2);
    await page.goto("/files");
    await expect(page.getByRole("link", { name: contract.address })).toHaveCount(2);
    for (const id of ids) {
      await page.goto(`/files/${id}`);
      await expect(page.getByText("1 on file")).toBeVisible();
    }
  });

  test("a file name with slashes, a drive letter or emoji is cleaned and the file is kept", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Odd names are checked on desktop.");
    const contract = freshContract("Names", testInfo.project.name);
    const buffer = await textPdf([contractLines(contract)]);
    await liveSignIn(page);
    await chooseFile(page, {
      name: "../C:\\evil/Crap \u{1F3E1} contract.pdf",
      mimeType: PDF,
      buffer,
    });
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await page.goto(`/files/${fileIdOf(page)}`);
    const row = page.locator('section[aria-labelledby="docs"] li');
    await expect(row).toContainText("Crap \u{1F3E1} contract.pdf");
    await expect(row).not.toContainText("evil");
    await expectNoLeaks(page);
  });

  test("a file name with a NUL character is turned away in plain words and nothing is kept", async ({
    page,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Odd names are checked on desktop.");
    const contract = freshContract("NulName", testInfo.project.name);
    await liveSignIn(page);
    const calls = (await gateway(request).calls()).length;
    await chooseFile(page, {
      name: "bad\u0000name.pdf",
      mimeType: PDF,
      buffer: await textPdf([contractLines(contract)]),
    });
    await expect(
      alertWith(
        page,
        "Something went wrong, and nothing was kept. Try again, or type the details.",
      ),
    ).toBeVisible();
    await expectNoLeaks(page);
    expect((await gateway(request).calls()).length).toBe(calls);
    await page.goto("/files");
    await expect(page.getByRole("link", { name: contract.address })).toHaveCount(0);
  });

  test("pasted text with NUL characters is read, with the NULs gone, and saved", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Odd text is checked on desktop.");
    const contract = freshContract("Nul", testInfo.project.name);
    await openNewFile(await signed(page));
    await page.getByRole("tab", { name: "Paste text" }).click();
    await page
      .getByLabel("Contract text")
      .fill(contractText(contract).replace("Buyer: ", "Buyer:\u0000 "));
    await page.getByRole("button", { name: "Read it" }).click();
    await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(contract.address);
  });
});

async function signed(page: Page): Promise<Page> {
  await liveSignIn(page);
  return page;
}
