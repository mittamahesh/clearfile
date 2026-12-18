import { expect, type Page, test } from "@playwright/test";

/** The settlement and money gate screens, on real workspace data. */

const actAs = (page: Page, name: RegExp) => page.getByRole("button", { name }).click();

test.describe("Settlement", () => {
  test("shows the $6.00 overage on 48 Oak Ave against its $352.00 limit, the clock and the trust account", async ({
    page,
  }) => {
    await page.goto("/files/48-oak-ave/settlement");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("48 Oak Ave");
    const fees = page.getByRole("region", { name: "Loan Estimate and Closing Disclosure" });
    const row = fees.getByRole("row", { name: /Recording fees/ });
    await expect(row).toContainText("$320.00");
    await expect(row).toContainText("$358.00");
    await expect(row).toContainText(/Over by \$6\.00|Cured by credit/);
    await expect(row).toContainText("$352.00");
    const clock = page.getByRole("region", { name: "Three-day clock" });
    await expect(clock.getByText("Sat, Dec 19")).toBeVisible();
    await expect(clock.getByText("Sunday, not counted")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Three-way trust reconciliation" }),
    ).toContainText("Bank and books differ by $0.00");
    await expect(page.getByRole("heading", { name: "Prorations" })).toBeVisible();
  });

  test("shows the payoff with its quote and page, and warns it runs out before closing", async ({
    page,
  }) => {
    await page.goto("/files/123-maple-st/settlement");
    const payoff = page.getByRole("region", { name: "Payoff" });
    await expect(payoff).toContainText("$212,438.60");
    await expect(payoff).toContainText("Total payoff amount: $212,400.18");
    await expect(payoff).toContainText("page 1");
    await expect(payoff.getByText("This letter runs out before closing")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign off settlement" })).toBeDisabled();
  });

  test("says unknown, never zero, when nothing has been read", async ({ page }) => {
    await page.goto("/files/310-birch-ln/settlement");
    await expect(page.getByText("The fees have not been read yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign off settlement" })).toBeDisabled();
  });

  test("has loading, empty and error states, and a page for a file that is not there", async ({
    page,
  }) => {
    await page.goto("/files/48-oak-ave/settlement?state=loading");
    await expect(page.getByRole("status").getByText("Loading the settlement")).toBeAttached();
    await page.goto("/files/48-oak-ave/settlement?state=empty");
    await expect(page.getByText("Nothing to reconcile yet")).toBeVisible();
    await page.goto("/files/48-oak-ave/settlement?state=error");
    await expect(
      page.getByRole("alert").getByText("We could not load this settlement"),
    ).toBeVisible();
    await page.goto("/files/nope/settlement");
    await expect(page.getByText("We cannot find that file")).toBeVisible();
  });

  test("adds the credit in one click, clears the blocker and keeps the clock", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "This changes the shared demo workspace once.");
    await page.goto("/files/48-oak-ave/settlement");
    const signOff = page.getByRole("button", { name: "Sign off settlement" });
    await expect(signOff).toBeDisabled();
    await page.getByRole("button", { name: "Add $6.00 credit" }).click();
    await expect(page.getByRole("button", { name: "Add $6.00 credit" })).toHaveCount(0);
    await expect(page.getByText("Nothing is in the way")).toBeVisible();
    await expect(signOff).toBeEnabled();
    await expect(
      page.getByRole("region", { name: "Three-day clock" }).getByText("Sat, Dec 19"),
    ).toBeVisible();
    await signOff.click();
    await expect(page.getByTestId("signed-off")).toContainText("Signed off by Cleo Closer on");
    await expect(page.getByRole("button", { name: "Sign off settlement" })).toHaveCount(0);
  });
});

test.describe("Money gate", () => {
  test("lists the releases, and shows accounts as last four digits only", async ({ page }) => {
    await page.goto("/money");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Money gate");
    const releases = page.getByRole("region", { name: "Releases" });
    await expect(releases.getByRole("link", { name: /123 Maple St/ })).toBeVisible();
    await expect(releases.getByRole("link", { name: /77 Elm St/ })).toContainText("Waiting");
    const compare = page.getByRole("region", { name: "Compare the instructions" });
    await expect(compare).toContainText("Locked, read only");
    await expect(compare.getByRole("cell", { name: /•••\d{4}/ }).first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/\d{9}/);
    const checks = page.getByRole("region", { name: "Before any money moves" });
    await expect(checks.getByRole("listitem")).toHaveCount(7);
  });

  test("opens another release from the list", async ({ page }) => {
    await page.goto("/money");
    await page.getByRole("link", { name: /77 Elm St/ }).click();
    await expect(page).toHaveURL(/file=77-elm-st/);
    await expect(page.getByRole("heading", { name: "77 Elm St", level: 2 })).toBeVisible();
  });

  test("has loading, empty and error states", async ({ page }) => {
    await page.goto("/money?state=loading");
    await expect(page.getByRole("status").getByText("Loading releases")).toBeAttached();
    await page.goto("/money?state=empty");
    await expect(page.getByText("No payoffs are waiting")).toBeVisible();
    await page.goto("/money?state=error");
    await expect(
      page.getByRole("alert").getByText("We could not load the money gate"),
    ).toBeVisible();
  });

  test("starts the demo over from the money page with the same action as Settings", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "This resets the shared demo workspace.");
    await page.goto("/money");
    await expect(page.getByRole("button", { name: "Start the demo over" })).toHaveCount(1);
    await page.getByRole("button", { name: "Start the demo over" }).click();
    await expect(page.getByText("The demo is back to the start of the morning.")).toBeVisible();
    await expect(page.getByRole("link", { name: /123 Maple St/ })).toContainText("Held");
  });

  test("held wire, call-back, re-verify, request, second approver, releasable", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "This changes the shared demo workspace once.");
    await page.goto("/money");
    const chips = page.getByRole("region", { name: "Before any money moves" });

    // It starts held: the new account differs, and the Release button is locked.
    await expect(page.getByRole("link", { name: /123 Maple St/ })).toContainText("Held");
    await expect(page.getByText("3 of 7 passed")).toBeVisible();
    const compare = page.getByRole("region", { name: "Compare the instructions" });
    await expect(compare.getByRole("cell", { name: /•••9082/ })).toBeVisible();
    await expect(compare.getByRole("cell", { name: /•••4417/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await expect(page.getByText("Release is locked until the checks pass.")).toBeVisible();

    // Cleo dials the number from the email. It is not on file, so it does not count.
    await expect(page.getByRole("heading", { name: /Acting as Cleo Closer/ })).toBeVisible();
    await page.getByLabel("Number you dialled").fill("555-010-9999");
    await page.getByRole("button", { name: "Record the call" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "does not count yet" })).toBeVisible();
    await expect(chips.getByText("Failed")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Verify the new instructions" })).toHaveCount(0);

    // She calls the number on file. Now the instructions can be verified.
    await page.getByLabel("Number you dialled").fill("(555) 010-0142");
    await page.getByLabel("Call notes").fill("Spoke with a payoff specialist");
    await page.getByRole("button", { name: "Record the call" }).click();
    await page.getByRole("button", { name: "Verify the new instructions" }).click();
    await expect(page.getByText("Verified by phone, Dec 17, 2026").first()).toBeVisible();
    await expect(page.getByText("6 of 7 passed")).toBeVisible();

    // Pat prepares the release. Pat can never approve it.
    await actAs(page, /Pat Processor/);
    await page.getByRole("button", { name: "Ask for the release" }).click();
    const approve = page.getByRole("button", { name: "Approve as Pat" });
    await expect(approve).toBeDisabled();
    await expect(
      page.getByText("Pat asked for this release, so Pat cannot approve it."),
    ).toBeVisible();

    // Cleo approves once. One approver is not enough.
    await actAs(page, /Cleo Closer/);
    await page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(page.getByText("Approved by Cleo Closer.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve as Cleo" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Authorise release" })).toBeDisabled();

    // Max is the second approver. Every check passes, and the Release button opens.
    await actAs(page, /Max Manager/);
    await page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(page.getByText("7 of 7 passed")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ready to authorise" })).toBeVisible();
    const authorise = page.getByRole("button", { name: "Authorise release" });
    await expect(authorise).toBeEnabled();
    await authorise.click();
    await expect(
      page
        .locator("main")
        .getByRole("status")
        .filter({ hasText: "Release authorised. Funds are sent by the bank portal." }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Authorise release" })).toHaveCount(0);
  });
});

test.describe("Phone layout", () => {
  for (const path of ["/money", "/files/48-oak-ave/settlement", "/files/123-maple-st/settlement"]) {
    test(`${path} fits 390px, with touch-sized buttons`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "phone", "Phone only.");
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
      for (const button of await page.locator("main").getByRole("button").all()) {
        if (!(await button.isVisible())) continue;
        expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    });
  }
});
