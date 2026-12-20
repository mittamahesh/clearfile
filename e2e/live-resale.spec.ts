import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import {
  buildResalePackage,
  type ResalePackageOptions,
  resalePackageAnswer,
} from "../packages/fixtures/src/resale-package";
import { gateway, marker } from "./gateway-fixtures";
import {
  expectNoLeaks,
  fileIdOf,
  freshStreet,
  LIVE_URL,
  liveSignIn,
  openNewFile,
} from "./live-intake-fixtures";
import { textPdf } from "./pdf-fixtures";

// The resale package reader on a live workspace (port 3104): a saved office, sign-in on, the package
// read twice through the scripted gateway. The package is the made-up one from packages/fixtures:
// "Sample Ridge Homeowners Association", "Example Management LLC", example.com. Nothing is real.

test.use({ baseURL: LIVE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PDF = "application/pdf";
const stamp = Date.now().toString(36);
let counter = 0;

/** One policy ended in 2020, the others end far in the future, so the result never depends on the day. */
const OPTIONS: ResalePackageOptions = {
  propertyExpires: "2020-06-30",
  generalLiabilityExpires: "2098-01-01",
  umbrellaExpires: "2099-06-01",
  duplicateInsurance: true,
};

/** A package and the scripted answer the gateway gives for it, under a name only this test uses. */
async function scriptedPackage(
  request: Parameters<typeof gateway>[0],
  project: string,
  change: (answer: Record<string, unknown>) => void = () => {},
): Promise<Buffer> {
  counter += 1;
  const name = `resale-${stamp}-${project}-${counter}`;
  const options = { ...OPTIONS, firstPageLines: [marker(name)] };
  const fixture = buildResalePackage(options);
  const answer = resalePackageAnswer(fixture, options) as Record<string, unknown>;
  change(answer);
  await gateway(request).script(name, { fields: {}, answer });
  return textPdf(fixture.pages);
}

/** Types a new file in and returns its id. */
async function newFile(page: Page, project: string): Promise<string> {
  await openNewFile(page);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page
    .getByLabel("Property address (required)")
    .fill(`${freshStreet("Ridge", project)}, Round Rock, TX 78664`);
  await page.getByLabel("Buyer").fill("Priya Natarajan");
  await page.getByLabel("Seller").fill("Tomas Brandvold");
  await page.getByLabel("Closing date").fill("2027-06-15");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  return fileIdOf(page);
}

/** Opens the resale screen of a file and uploads a package on it. */
async function uploadPackage(page: Page, id: string, pdf: Buffer): Promise<void> {
  await page.goto(`/files/${id}/resale`);
  await page.waitForLoadState("networkidle");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "package.pdf", mimeType: PDF, buffer: pdf });
  await page.getByRole("button", { name: "Upload and read" }).click();
  await expect(page.getByRole("heading", { name: "Check these" })).toBeVisible();
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
  ).toEqual([]);
}

test.describe("a resale package with an expired policy and two payment addresses", () => {
  test("is read twice and shows the certificate, the insurance, the checklist and the flags", async ({
    page,
    request,
  }, testInfo) => {
    const api = gateway(request);
    const pdf = await scriptedPackage(request, testInfo.project.name);
    await liveSignIn(page, "processor");
    const id = await newFile(page, testInfo.project.name);
    const before = (await api.calls()).filter((call) => call.type === "resale").length;
    await uploadPackage(page, id, pdf);
    expect((await api.calls()).filter((call) => call.type === "resale").length - before).toBe(2);

    // The certificate: each value with the words and the page it came from.
    await expect(page.getByText("Read twice.", { exact: false }).first()).toBeVisible();
    await expect(
      page.getByText("Page 2: “Regular assessment: $250.00 per quarter”").first(),
    ).toBeVisible();
    await expect(
      page.getByText("Page 3: “Signed by: Dana Sample, Authorized Agent”"),
    ).toBeVisible();

    // The insurance table: the policy that ended in 2020 is expired, the others are in force.
    const table = page.getByRole("table", { name: /Insurance policies/ });
    await expect(table.getByRole("row", { name: /^Property/ })).toContainText("Expired");
    await expect(table.getByRole("row", { name: /^General liability/ })).toContainText("In force");
    await expect(page.getByText("Property policy: expired")).toBeVisible();

    // Two addresses to pay, in two documents: the phone rule, never "verified".
    const flags = page.locator('section[aria-labelledby="resale-flags"]');
    await expect(flags.getByText("Payment addresses differ between documents")).toBeVisible();
    await expect(
      flags.getByText(/Verify by phone to a number you already trust/).first(),
    ).toBeVisible();
    await expect(flags.getByText("PO Box 4410, Anytown, TX 75000").first()).toBeVisible();
    await expect(flags.getByText(/3300 Placeholder Plaza/).first()).toBeVisible();
    await expect(flags.getByText("Manager names differ between documents")).toBeVisible();
    await expect(
      flags.getByText(/Ask for the ledger and a figure for the closing date/),
    ).toBeVisible();
    await expect(flags.getByText(/pages 10 to 11 repeat pages 8 to 9/)).toBeVisible();
    // Nothing is ever shown as verified: the page only says a person has to do it.
    await expect(page.getByText(/^verified$/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /verified/i })).toHaveCount(0);

    // The checklist says "not seen", never "missing". The fees add up because every amount was read.
    const checklist = page.locator('section[aria-labelledby="resale-checklist"]');
    await expect(checklist.getByText("Not seen in this package")).toHaveCount(2);
    await expect(checklist).not.toContainText(/missing/i);
    await expect(page.getByText("Total $375.00")).toBeVisible();
    await expectNoLeaks(page);

    // The file page has a door to it.
    await page.goto(`/files/${id}`);
    await expect(page.getByRole("link", { name: "Open the resale package" })).toBeVisible();
    if (testInfo.project.name === "phone") {
      for (const path of [`/files/${id}/resale`, `/files/${id}`]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        expect(await overflow(page), `${path} scrolls sideways`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("a person enters a value the reads could not settle, and the audit trail says who", async ({
    page,
    request,
  }, testInfo) => {
    // The model says "yes" for a box whose printed line shows "No" checked: the box is unclear.
    const pdf = await scriptedPackage(request, testInfo.project.name, (answer) => {
      const certificate = answer.certificate as Record<string, { value: string | null }>;
      const box = certificate.first_refusal;
      if (box !== undefined) box.value = "yes";
    });
    await liveSignIn(page, "processor");
    const id = await newFile(page, testInfo.project.name);
    await uploadPackage(page, id, pdf);

    const row = page.locator('[data-fact="cert.first_refusal"]');
    await expect(row).toContainText("Needs a person");
    await expect(row).toContainText("The value could not be verified");
    await expect(page.getByText("Checked box unclear: right of first refusal")).toBeVisible();

    await row.getByText("Enter this value").click();
    await row.getByLabel("Value").selectOption("no");
    await row.getByLabel("Why are you entering it?").fill("Read the page myself: No is checked.");
    await row.getByRole("button", { name: "Save the value" }).click();
    await expect(row).toContainText("Entered by Pat Example");
    await expect(row).toContainText("Read the page myself: No is checked.");
    await expect(page.getByText("Checked box unclear: right of first refusal")).toHaveCount(0);

    // It stays after a reload, and the file's own history records the entry.
    await page.reload();
    await expect(page.locator('[data-fact="cert.first_refusal"]')).toContainText(
      "Entered by Pat Example",
    );
    await page.goto(`/files/${id}`);
    await expect(page.getByText(/Entered a value in the resale package/)).toBeVisible();
    await expect(page.getByText(/Read the resale package twice/)).toBeVisible();
  });

  test("a package over 4 MB is turned away in plain words before anything is sent", async ({
    page,
  }, testInfo) => {
    await liveSignIn(page, "processor");
    const id = await newFile(page, testInfo.project.name);
    await page.goto(`/files/${id}/resale`);
    await page.waitForLoadState("networkidle");
    const big = Buffer.concat([await textPdf([["A page"]]), Buffer.alloc(4 * 1024 * 1024 + 1)]);
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: "big.pdf", mimeType: PDF, buffer: big });
    await expect(page.locator('p[role="alert"]')).toContainText("over 4 MB");
    await expect(page.locator('p[role="alert"]')).toContainText("Split the package");
    await expect(page.getByRole("button", { name: "Upload and read" })).toBeDisabled();
  });
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test(`the resale screen has no accessibility violations, ${scheme}`, async ({
      page,
      request,
    }, testInfo) => {
      const pdf = await scriptedPackage(request, testInfo.project.name);
      await liveSignIn(page, "processor");
      const id = await newFile(page, testInfo.project.name);
      await uploadPackage(page, id, pdf);
      await page.getByText("Correct this value").first().click();
      await expectNoViolations(page);
    });
  });
}
