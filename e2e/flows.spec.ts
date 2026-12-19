import { expect, test } from "@playwright/test";
import { actAs, clientLink, resetDemo } from "./helpers";

// The demo workspace lives in the server's memory. Tests that read it are safe in any order; the
// ones that change it say so, run on the desktop project, and put the morning back first.
const desktopOnly = (name: string) => name !== "desktop";

test.describe("Today", () => {
  test("ranks held money first and opens it from the keyboard with j and Enter", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Keyboard shortcuts are for desktop.");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Cleo");
    const first = page.locator("[data-row-action]").first();
    await expect(page.locator("[data-queue-row]").first()).toContainText("Held");
    await page.keyboard.press("j");
    await expect(first).toBeFocused();
    await page.keyboard.press("j");
    await expect(page.locator("[data-row-action]").nth(1)).toBeFocused();
    await page.keyboard.press("k");
    await expect(first).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/(money|inbox)/);
  });

  test("filters the list to risks and to approvals, with counts that add up", async ({ page }) => {
    await page.goto("/");
    const label = async (name: RegExp) =>
      (await page.getByRole("button", { name }).textContent()) ?? "";
    const count = (text: string) => Number(/(\d+)/.exec(text)?.[1] ?? "-1");
    const all = count(await label(/^All \d+/));
    const risks = count(await label(/^Risks \d+/));
    const approvals = count(await label(/^Approvals \d+/));
    expect(risks + approvals).toBe(all);
    await page.getByRole("button", { name: /^Risks \d+/ }).click();
    await expect(page.locator("[data-queue-row]")).toHaveCount(risks);
    await page.getByRole("button", { name: /^Approvals \d+/ }).click();
    await expect(page.locator("[data-queue-row]")).toHaveCount(approvals);
  });

  test("shows loading, empty and error states", async ({ page }) => {
    await page.goto("/?state=loading");
    await expect(page.getByRole("status").getByText("Loading what needs you")).toBeAttached();
    await page.goto("/?state=empty");
    await expect(page.getByText("You are all caught up")).toBeVisible();
    await page.goto("/?state=error");
    await expect(
      page.getByRole("alert").filter({ hasText: "We could not load your list" }),
    ).toBeVisible();
  });
});

test.describe("Command palette", () => {
  test("opens with the shortcut, finds a real file and goes there", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "Shortcut is for desktop; phones use the button.");
    await page.goto("/");
    // The shortcut is listened for once the page's scripts have started; wait for them.
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("ControlOrMeta+k");
    const box = page.getByRole("combobox", { name: "Search files and screens" });
    await expect(box).toBeFocused();
    await box.fill("patel");
    await expect(page.getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/files\/file-48-oak$/);
  });

  test("finds a person and a document, as its placeholder says", async ({ page }) => {
    await page.goto("/files");
    await page
      .getByRole("button", { name: /Search files/ })
      .first()
      .click();
    const box = page.getByRole("combobox", { name: "Search files and screens" });
    await expect(box).toHaveAttribute("placeholder", "Search files, people, documents or screens");
    await box.fill("cleo");
    await expect(page.getByRole("option", { name: /Cleo Closer/ })).toContainText("Person");
    await box.fill("payoff letter");
    await expect(page.getByRole("option", { name: /Payoff letter/ }).first()).toContainText(
      "Document",
    );
  });

  test("closes with Escape and explains when nothing matches", async ({ page }) => {
    await page.goto("/files");
    await page
      .getByRole("button", { name: /Search files/ })
      .first()
      .click();
    const box = page.getByRole("combobox", { name: "Search files and screens" });
    await box.fill("zzzz");
    await expect(page.getByText(/Nothing matches/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
  });
});

test.describe("Files", () => {
  test("searches the real files, and says when none match", async ({ page }) => {
    await page.goto("/files");
    const search = page.getByRole("searchbox", { name: /Search files by address/ });
    await search.fill("harbor");
    await expect(page.getByRole("link", { name: /123 Maple St/ }).first()).toBeVisible();
    await search.fill("zzzz");
    await expect(page.getByText("No files match")).toBeVisible();
  });

  test("opens a file with its stages, checklist, documents and activity", async ({ page }) => {
    await page.goto("/files/file-123-maple");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await expect(page.getByRole("list", { name: "Stages of this file" })).toBeVisible();
    for (const name of ["Requirements", "Documents", "Activity"]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
    }
    await expect(page.getByText(/\$1,900\.18 above the/).first()).toBeVisible();
  });

  test("opens the same file from the address slug the money screens use", async ({ page }) => {
    await page.goto("/files/48-oak-ave");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("48 Oak Ave");
  });

  test("the money screen in the demo says it is a demo, and offers to start over", async ({
    page,
  }) => {
    await page.goto("/money");
    await expect(page.getByText("This is a demo workspace.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start the demo over" })).toBeVisible();
  });

  test("says a file is not there instead of showing someone else's", async ({ page }) => {
    await page.goto("/files/nope");
    await expect(page.getByText(/not found|cannot find/i).first()).toBeVisible();
  });
});

test.describe("Document review", () => {
  test("scrolls to #review on a hard page load, on desktop and phone", async ({ page }) => {
    await page.goto("/files/file-123-maple?doc=doc-payoff-maple#review");
    await expect(page.locator("#review")).toBeInViewport();
    await page.reload();
    await expect(page.locator("#review")).toBeInViewport();
  });

  test("scrolls to the sign-off card from #signoff on a hard load", async ({ page }) => {
    await page.goto("/files/48-oak-ave/settlement#signoff");
    await expect(page.locator("#signoff")).toBeInViewport();
  });

  test("marks the verbatim quote on the cited page when a row is picked", async ({ page }) => {
    await page.goto("/files/file-123-maple?doc=doc-payoff-maple");
    await expect(page.getByText("The sums are worked out by the app")).toBeVisible();
    await page.getByRole("button", { name: /Good-through date/ }).click();
    const mark = page.locator("mark");
    await expect(mark).toHaveText("This payoff is good through December 21, 2026.");
    await expect(page.getByText("Page 1 of 2 · the quote is here")).toBeVisible();
  });

  test("shows the $1,900.18 gap against the estimate and when the letter expires", async ({
    page,
  }) => {
    await page.goto("/files/file-123-maple?doc=doc-payoff-maple");
    await expect(
      page.getByText(
        "The amount is $1,900.18 above the estimate, and the letter expires Dec 21, 2026, a day before closing.",
      ),
    ).toBeVisible();
    await expect(page.getByText("$212,400.18").first()).toBeVisible();
  });

  test("shows routing and account numbers masked in the list of values", async ({ page }) => {
    await page.goto("/files/file-123-maple?doc=doc-payoff-maple");
    await expect(page.getByRole("button", { name: /Routing number/ })).toContainText("•••••2461");
    await expect(page.getByRole("button", { name: /Account number/ })).toContainText("•••• 9082");
  });
});

test.describe("New file and a person's choice", () => {
  test("reads a contract, leaves the unclear date to a person, then starts the file", async ({
    page,
  }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "This changes the shared demo workspace.");
    await resetDemo(page);
    await page.goto("/files/new");
    await page.getByRole("button", { name: "Try the sample contract" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("310 Birch Ln");
    const start = page.getByRole("button", { name: "Confirm and start file" });
    await expect(start).toBeDisabled();

    const closing = page.getByRole("button", { name: /Closing date/ });
    await expect(closing).toContainText("Unknown");
    await closing.click();
    await expect(page.locator("mark")).toContainText("Closing date: January 8, 2027");
    await expect(
      page.getByText("Reads that found nothing are not shown, and nothing was guessed."),
    ).toBeVisible();

    await page.getByRole("button", { name: /Jan 11, 2027/ }).click();
    await page.getByLabel(/Why this value/).fill("Lender confirmed the later date by phone");
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(page.getByText("Entered by a person")).toBeVisible();
    await expect(page.getByText("Jan 11, 2027").first()).toBeVisible();
    await expect(start).toBeEnabled();

    await start.click();
    await expect(page).toHaveURL(/\/files\/file-310-birch$/);
    await expect(page.getByText("Entered closing date: 2027-01-11")).toBeVisible();
    await resetDemo(page);
  });

  test("will not save a choice without a note", async ({ page }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "This changes the shared demo workspace.");
    await resetDemo(page);
    await page.goto("/files/new");
    await page.getByRole("button", { name: "Try the sample contract" }).click();
    await page.getByRole("button", { name: /Closing date/ }).click();
    await page.getByRole("button", { name: /Jan 8, 2027/ }).click();
    await page.getByRole("button", { name: "Use this value" }).click();
    await expect(page.getByLabel(/Why this value/)).toBeFocused();
    await expect(page.getByRole("button", { name: "Confirm and start file" })).toBeDisabled();
    await resetDemo(page);
  });

  test("turns away a file it cannot read", async ({ page }) => {
    await resetDemo(page);
    await page.goto("/files/new");
    await page.waitForLoadState("networkidle");
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("hello"),
    });
    await expect(page.getByRole("alert").filter({ hasText: "We can read PDFs" })).toBeVisible();
  });
});

test.describe("Inbox", () => {
  test("shows what became of each email, and that the agent can only sort and draft", async ({
    page,
  }) => {
    await page.goto("/inbox");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inbox");
    await expect(
      page.getByText(/can only classify and draft|can only sort and draft/).first(),
    ).toBeVisible();
    const list = page.getByRole("list", { name: "Emails" });
    for (const chip of ["Attached", "Needs a person", "Held"]) {
      await expect(list.getByText(chip, { exact: true }).first()).toBeVisible();
    }
    await expect(list.getByText("Looks like phishing. Do not click links or reply.")).toBeVisible();
  });

  test("opens an email to show what the assistant decided and why", async ({ page }) => {
    await page.goto("/inbox");
    await page.getByRole("link", { name: /Do you offer commercial closings/ }).click();
    await expect(page).toHaveURL(/email=email-unrelated-vendor/);
    const detail = page.getByRole("article");
    await expect(detail.getByText("What the assistant decided")).toBeVisible();
    await expect(detail.getByText("does not clearly belong to one file").first()).toBeVisible();
    await expect(detail.getByText("What it cannot do")).toBeVisible();
    await expect(detail.getByText("Unmatched mail")).toBeVisible();
    await expect(detail.getByTestId("email-summary")).toContainText(
      "A vendor asks whether Maple Title handles commercial closings.",
    );
  });

  test("labels mail that matched no file 'Unmatched mail' on Inbox and Today, never a guess", async ({
    page,
  }) => {
    await page.goto("/inbox");
    const list = page.getByRole("list", { name: "Emails" });
    await expect(list.getByText("Unmatched mail").first()).toBeVisible();
    await page.goto("/");
    await expect(
      page.locator("[data-queue-row]", { hasText: "Unmatched mail" }).first(),
    ).toBeVisible();
  });

  test("sorts a simulated email, then shows it with its outcome and nothing sent", async ({
    page,
  }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "This changes the shared demo workspace.");
    await resetDemo(page);
    await page.goto("/inbox");
    await page.getByRole("button", { name: /Simulate inbound/ }).click();
    await page.getByRole("button", { name: /Payoff statement - 77 Elm St/ }).click();
    await expect(
      page.getByText(/was matched to a file|was passed to a person|was held/),
    ).toBeVisible();
    await expect(page.getByText(/Nothing was sent/)).toBeVisible();
    const list = page.getByRole("list", { name: "Emails" });
    await expect(list.getByRole("link", { name: /Payoff statement - 77 Elm St/ })).toBeVisible();
    await page.getByRole("button", { name: /Simulate inbound/ }).click();
    await expect(page.getByRole("button", { name: /Payoff statement - 77 Elm St/ })).toBeDisabled();
    await resetDemo(page);
  });
});

test.describe("Acting as, and approving with two people", () => {
  test("refuses the person who wrote the draft, then sends when a second person approves", async ({
    page,
  }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "This changes the shared demo workspace.");
    await resetDemo(page);
    await actAs(page, "Processor");
    await page.goto("/files/file-123-maple");
    const approve = page.getByRole("button", { name: /Approve and send/ });
    await approve.click();
    await expect(
      page.getByRole("alert").filter({ hasText: "You cannot approve your own request" }),
    ).toBeVisible();
    await actAs(page, "Closer");
    await page.goto("/files/file-123-maple");
    await page.getByRole("button", { name: /Approve and send/ }).click();
    await expect(
      page.getByText(/Approved and sent to Maple Court HOA Manager/).first(),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Approve and send/ })).toHaveCount(0);
    await resetDemo(page);
  });

  test("remembers who you are acting as, and the heading says so", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "phone", "The sidebar switcher is for desktop.");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Cleo");
    await page.getByRole("complementary").getByRole("button", { name: "Manager" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Max");
    await page.getByRole("complementary").getByRole("button", { name: "Closer" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Cleo");
  });

  test("runs chasing now, and nothing is sent", async ({ page }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "This changes the shared demo workspace.");
    await resetDemo(page);
    await actAs(page, "Processor");
    await page.goto("/files/file-48-oak");
    await page.getByRole("button", { name: "Run chasing now" }).click();
    await expect(
      page.getByText(/Drafted \d+ follow-ups?\. Nothing is sent|Nothing to chase right now/),
    ).toBeVisible();
    await resetDemo(page);
  });
});

test.describe("Audit trail", () => {
  test("says plainly that the chain is intact when a closer verifies it", async ({ page }) => {
    await page.goto("/files/file-123-maple");
    await page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(page.getByText(/The audit chain is intact/)).toBeVisible();
  });

  test("refuses a processor, who cannot read the audit trail", async ({ page }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "Switching person is checked on desktop.");
    await actAs(page, "Processor");
    await page.goto("/files/file-123-maple");
    await page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /cannot check the audit trail/ }),
    ).toBeVisible();
    await actAs(page, "Closer");
  });
});

test.describe("Reports and Settings", () => {
  test("report files by stage, queue ages, drafts waiting and what the reads accepted", async ({
    page,
  }) => {
    await page.goto("/reports");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reports");
    for (const name of [/Files by stage/, /age/i, /Drafts/, /reads/i]) {
      await expect(page.getByRole("heading", { name }).first()).toBeVisible();
    }
    await expect(page.getByText(/were accepted because all three reads agreed/)).toBeVisible();
  });

  test("settings state the rules in force and the AI mode, read-only", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
    await expect(page.getByText("AI mode: recorded").first()).toBeVisible();
    await expect(page.getByText("Three-day clock")).toBeVisible();
    await expect(page.getByText("Two people for anything that goes out")).toBeVisible();
    await expect(page.getByText("The inbox agent cannot send")).toBeVisible();
  });
});

test.describe("Client status page", () => {
  test("is plain language, read-only and has no staff navigation", async ({ page }) => {
    await page.goto(await clientLink(page, "file-123-maple"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await expect(page.getByText("We will never change wire instructions")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByText(/Pat Processor|Max Manager|payoff|queue/i)).toHaveCount(0);
  });

  test("keeps every button at least 44px tall", async ({ page }) => {
    await page.goto(await clientLink(page, "file-123-maple"));
    for (const button of await page.getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test("tells a client with a bad, forged or retargeted link what to do", async ({ page }) => {
    const good = await clientLink(page, "file-123-maple");
    const token = good.split("/status/")[1]?.split("?")[0] ?? "";
    const [, expiry = "", signature = ""] = token.split(".");
    for (const bad of [
      "not-a-real-token",
      `file-48-oak.${expiry}.${signature}`,
      `file-123-maple.2099-01-01.${signature}`,
      `${token}x`,
    ]) {
      await page.goto(`/status/${bad}`);
      await expect(page.getByText("This link is not working")).toBeVisible();
      await expect(page.getByText(/Maple|Oak/)).toHaveCount(0);
    }
  });
});

test.describe("Phone layout", () => {
  test("has a bottom tab bar with 48px tabs and no sidebar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    await page.goto("/");
    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar).toBeVisible();
    for (const link of await bar.getByRole("link").all()) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    }
  });

  test("never scrolls sideways on any screen", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    for (const path of [
      "/",
      "/files",
      "/files/file-123-maple?doc=doc-payoff-maple",
      "/files/new",
      "/inbox?email=email-phishing-verify",
      "/reports",
      "/settings",
    ]) {
      await page.goto(path);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path,
      ).toBeLessThanOrEqual(390);
    }
  });

  test("lets a phone switch who it acts as from the header menu", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    await page.goto("/");
    await page.getByLabel(/Change who you act as/).click();
    await page.getByRole("button", { name: "Manager" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Max");
    await actAs(page, "Closer");
  });
});

test.describe("theme", () => {
  test.afterEach(async ({ page }) => {
    await page.context().clearCookies();
  });

  test("Dark from Settings turns every screen dark, and keeps it across pages and visits", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/settings");
    const bg = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(await bg()).toBe("rgb(247, 245, 255)");
    const appearance = page.getByRole("region", { name: "Appearance" });
    await expect(appearance.getByRole("button", { name: "System" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await appearance.getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bg()).toBe("rgb(19, 17, 31)");
    await expect(appearance.getByRole("button", { name: "Dark" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goto("/files");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bg()).toBe("rgb(19, 17, 31)");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("Light wins over a dark device, and System hands the choice back to the device", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/settings");
    const bg = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(await bg()).toBe("rgb(19, 17, 31)");
    const appearance = page.getByRole("region", { name: "Appearance" });
    await appearance.getByRole("button", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await bg()).toBe("rgb(247, 245, 255)");
    await appearance.getByRole("button", { name: "System" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
    expect(await bg()).toBe("rgb(19, 17, 31)");
  });

  test("the theme icon in the top bar shows the choice and opens a menu of three", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const icon = page.getByRole("button", { name: /^Theme: System/ });
    await expect(icon).toBeVisible();
    // Closed, the menu is not on offer.
    await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveCount(0);
    await icon.click();
    await expect(page.getByRole("button", { name: "Light", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "System", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    // The menu closes on its own, and the icon now says Dark.
    await expect(page.getByRole("button", { name: /^Theme: Dark/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Light", exact: true })).toHaveCount(0);
  });

  test("Escape closes the menu and gives focus back to the icon", async ({ page }) => {
    await page.goto("/");
    const icon = page.getByRole("button", { name: /^Theme:/ });
    await icon.click();
    await expect(icon).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(icon).toHaveAttribute("aria-expanded", "false");
    await expect(icon).toBeFocused();
  });

  test("pressing elsewhere closes the menu", async ({ page }) => {
    await page.goto("/");
    const icon = page.getByRole("button", { name: /^Theme:/ });
    await icon.click();
    await expect(icon).toHaveAttribute("aria-expanded", "true");
    // The top-left corner of the heading is clear of the menu, which hangs from the right.
    await page.getByRole("heading", { level: 1 }).click({ position: { x: 4, y: 4 } });
    await expect(icon).toHaveAttribute("aria-expanded", "false");
  });
});
