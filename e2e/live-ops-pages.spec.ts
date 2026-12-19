import { expect, type Page, test } from "@playwright/test";
import { addDays } from "../packages/core/src/dates.ts";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  axeViolations,
  dayIn,
  horizontalOverflow,
  shortDate,
  signInOn,
  startTypedFile,
  typeFile,
} from "./ops-fixtures";

// Every main screen of a live workspace, empty and then with a file in it. Its own server and
// throwaway database, so the empty checks really are of an empty office. Everything is made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

/** Words from the demo story. None of them may ever appear in a live office. */
const DEMO_WORDS =
  /Maple|Oak Ave|Birch|Elm St|Harbor|Pat Processor|Cleo Closer|Max Manager|Dana Kim/;
const ADDRESS = "12 Example Lane, Testville";
let fileId = "";

/** The visible one: the table on a wide screen, the cards on a phone. */
const onScreen = (page: Page, text: string | RegExp) =>
  page.getByText(text).locator("visible=true");

const SCREENS = (fileId: string | null): Array<[string, string]> => [
  ["Today", "/"],
  ["Files", "/files"],
  ["New file", "/files/new"],
  ["Inbox", "/inbox"],
  ["Money gate", "/money"],
  ["Reports", "/reports"],
  ["Settings", "/settings"],
  ...(fileId === null
    ? []
    : ([
        ["File", `/files/${fileId}`],
        ["Settlement", `/files/${fileId}/settlement`],
      ] as Array<[string, string]>)),
];

async function body(page: Page): Promise<string> {
  return page.locator("body").innerText();
}

test.describe("an empty office", () => {
  test("shows plain empty states and none of the demo", async ({ page }) => {
    await signInOn(page, stack, "manager");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Max");
    await expect(page.getByText("Nothing needs you right now.")).toBeVisible();
    await expect(page.getByText("No closings coming up.")).toBeVisible();

    await page.goto(`${stack.url}/files`);
    await expect(page.getByRole("heading", { level: 1, name: "Files" })).toBeVisible();
    await expect(page.getByText("No files yet")).toBeVisible();
    await expect(page.getByRole("link", { name: "Start a file from a contract" })).toBeVisible();

    await page.goto(`${stack.url}/reports`);
    await expect(page.getByText("No document has been read yet.")).toBeVisible();
    await expect(page.getByText("Nothing waiting").first()).toBeVisible();

    await page.goto(`${stack.url}/money`);
    await expect(page.getByText("No payoffs are waiting")).toBeVisible();

    await page.goto(`${stack.url}/files/not-a-file`);
    await expect(page.getByText("We cannot find that file")).toBeVisible();

    for (const [name, path] of SCREENS(null)) {
      await page.goto(`${stack.url}${path}`);
      await expect(page.getByRole("heading", { level: 1 }), name).toBeVisible();
      expect(await body(page), name).not.toMatch(DEMO_WORDS);
      expect(await axeViolations(page), `${name}, empty`).toEqual([]);
      expect(await horizontalOverflow(page), `${name}, empty, overflows`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("a file in the office", () => {
  const closing = dayIn("America/Chicago", 40);

  test("is made by typing the details, and shows on every screen that lists files", async ({
    page,
  }) => {
    await signInOn(page, stack, "manager");
    fileId = await typeFile(page, stack, {
      address: ADDRESS,
      buyer: "Bea Buyer",
      seller: "Sam Seller",
      price: "350000",
      closingDate: closing,
    });
    // With a closing date the file is ready to start.
    await expect(page.getByRole("button", { name: "Start the file" })).toBeEnabled();

    await page.goto(`${stack.url}/files`);
    await expect(onScreen(page, ADDRESS)).toBeVisible();
    await expect(onScreen(page, "Bea Buyer buying from Sam Seller")).toBeVisible();
    await expect(onScreen(page, "Intake")).toBeVisible();
    await expect(page.getByText("1 file shown")).toBeVisible();
    await page.goto(`${stack.url}/reports`);
    await expect(page.getByText("Files open").locator("..")).toContainText("1");
  });

  test("builds its checklist from the closing date, and only then", async ({ page }) => {
    await signInOn(page, stack, "manager", `/files/new?file=${fileId}`);
    await startTypedFile(page, fileId);
    await expect(page.getByText("0 of 5 done")).toBeVisible();
    const due = (label: string, daysBefore: number): [string, string] => [
      label,
      shortDate(addDays(closing, -daysBefore)),
    ];
    const requirements = page.getByRole("region", { name: "Requirements" });
    for (const [label, date] of [
      due("Fully signed purchase contract", 30),
      due("Title commitment", 21),
      due("HOA payoff and status letter", 14),
      due("Closing Disclosure delivered to borrower", 5),
      due("Closing attendees confirmed", 2),
    ] as Array<[string, string]>) {
      const item = requirements.getByRole("listitem").filter({ hasText: label });
      await expect(item, label).toContainText(`Needed by ${date}`);
    }
    await expect(page.getByText("Built the checklist: 5 requirements.")).toBeVisible();
  });

  test("keeps a file with no closing date from starting, and says what is missing", async ({
    page,
  }) => {
    await signInOn(page, stack, "manager");
    const id = await typeFile(page, stack, {
      address: "9 Undated Way, Testville",
      buyer: "Cy Buyer",
      seller: "Di Seller",
    });
    await expect(page.getByRole("button", { name: "Start the file" })).toBeDisabled();
    await expect(page.getByText(/add the closing date\. Nothing is guessed/)).toBeVisible();
    await page.goto(`${stack.url}/files/${id}`);
    await expect(page.getByText("This file has not started yet")).toBeVisible();
    await expect(page.getByText("Checklist builds when you start the file")).toBeVisible();
  });

  test("lists the file on Today, Files, Reports and in the search", async ({ page }) => {
    await signInOn(page, stack, "manager");
    await expect(page.getByText("Next closings")).toBeVisible();
    await expect(onScreen(page, ADDRESS).first()).toBeVisible();
    await page.goto(`${stack.url}/files`);
    await page.getByRole("searchbox", { name: /Search files/ }).fill("Bea");
    await expect(onScreen(page, ADDRESS)).toBeVisible();
    await page.getByRole("searchbox", { name: /Search files/ }).fill("zzzz nobody");
    await expect(onScreen(page, ADDRESS)).toHaveCount(0);
    await page.goto(`${stack.url}/reports`);
    await expect(page.getByText("Files by stage")).toBeVisible();
    expect(await body(page)).not.toMatch(DEMO_WORDS);
  });

  test("the command palette finds the file by address, by a buyer and by a seller", async ({
    page,
  }) => {
    await signInOn(page, stack, "closer");
    for (const query of ["Example Lane", "Bea Buyer", "Seller"]) {
      await page.keyboard.press("ControlOrMeta+k");
      const dialog = page.getByRole("dialog", { name: "Search files and screens" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("combobox").fill(query);
      await expect(dialog.getByRole("option", { name: new RegExp(ADDRESS) }), query).toBeVisible();
      await dialog.getByRole("combobox").press("Enter");
      await expect(page).toHaveURL(new RegExp(`/files/${fileId}$`));
      await page.goto(`${stack.url}/`);
    }
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Search files and screens" });
    await dialog.getByRole("combobox").fill("Maple");
    await expect(dialog.getByText("Nothing matches")).toBeVisible();
  });

  test("the command palette finds a team member by name, as the placeholder says it can", async ({
    page,
  }) => {
    await signInOn(page, stack, "closer");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Search files and screens" });
    await expect(dialog.getByRole("combobox")).toHaveAttribute(
      "placeholder",
      "Search files, people, documents or screens",
    );
    await dialog.getByRole("combobox").fill("Cleo");
    const option = dialog.getByRole("option", { name: /Cleo Example/ });
    await expect(option).toBeVisible();
    await expect(option).toContainText("Team member · Closer");
    await expect(option).toContainText("Person");
    await dialog.getByRole("combobox").press("Enter");
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("shows every screen in a live office with no console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await signInOn(page, stack, "processor");
    for (const [name, path] of SCREENS(fileId)) {
      const response = await page.goto(`${stack.url}${path}`);
      expect(response?.status(), name).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }), name).toBeVisible();
      expect(await body(page), name).not.toMatch(DEMO_WORDS);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("every screen, on every size", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`has no accessibility violations and fits the window, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await signInOn(page, stack, "manager");
      const background = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      expect(background).toBe(scheme === "dark" ? "rgb(19, 17, 31)" : "rgb(247, 245, 255)");
      expect(fileId).not.toBe("");
      for (const [name, path] of SCREENS(fileId)) {
        await page.goto(`${stack.url}${path}`);
        await expect(page.getByRole("heading", { level: 1 }), name).toBeVisible();
        expect(await axeViolations(page), `${name} (${scheme})`).toEqual([]);
        expect(await horizontalOverflow(page), `${name} overflows`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("the theme", () => {
  test("Light, Dark and System are remembered across pages, reloads and signing in again", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signInOn(page, stack, "manager", "/settings");
    const html = page.locator("html");
    const appearance = page.getByRole("region", { name: "Appearance" });
    await expect(appearance.getByRole("button", { name: "System" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await appearance.getByRole("button", { name: "Dark" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    for (const path of ["/files", "/reports", "/settings"]) {
      await page.goto(`${stack.url}${path}`);
      await expect(html).toHaveAttribute("data-theme", "dark");
    }
    // The server draws it dark from the first byte: no flash of the light page.
    const first = await page
      .context()
      .request.get(`${stack.url}/files`, { headers: { accept: "text/html" } });
    expect(await first.text()).toMatch(/<html[^>]*data-theme="dark"/);
    // Signing out and in again keeps it: it belongs to the browser, not the session.
    await page.goto(`${stack.url}/settings`);
    await page
      .getByRole("region", { name: "Your sign-in" })
      .getByRole("button", { name: "Sign out" })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(html).toHaveAttribute("data-theme", "dark");
    await signInOn(page, stack, "manager", "/settings");
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page
      .getByRole("region", { name: "Appearance" })
      .getByRole("button", { name: "Light" })
      .click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");
    await page
      .getByRole("region", { name: "Appearance" })
      .getByRole("button", { name: "System" })
      .click();
    await expect(html).not.toHaveAttribute("data-theme", /.+/);
  });
});
