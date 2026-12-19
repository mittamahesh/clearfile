import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import {
  BASE_URL,
  CLOSING_DATE,
  checksCard,
  DEMO_DAY,
  forcePress,
  freshAddress,
  HELD_WIRE,
  LENDER_PHONE,
  LENDER_PHONE_TYPED,
  mainText,
  NAMES,
  OTHER_PHONE,
  openRelease,
  PAYOFF_TOTAL,
  personSession,
  refusal,
  seedRelease,
  slugOf,
  typeAFile,
  VERIFIED_ON,
} from "./live-money-fixtures";

// The money release flow in a live workspace: sign-in on, a throwaway Postgres, three people of
// three roles. Everything is made up. Nothing leaves the machine and nothing moves money.

test.use({ baseURL: BASE_URL });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.describe("the money release, start to finish", () => {
  test("verify by call-back, request, two other approvers, authorise, and every step has its person", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The phone project has its own, shorter check.");
    const address = freshAddress("Meridian", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const pat = await personSession(browser, testInfo, "processor");
    const max = await personSession(browser, testInfo, "manager");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await seedRelease(fileId, HELD_WIRE);

    // It starts held. The account on the new request is not the verified one, and nothing is open.
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByRole("heading", { name: /Acting as/ })).toHaveCount(0);
    await expect(cleo.page.getByRole("link", { name: new RegExp(address) })).toContainText("Held");
    await expect(cleo.page.getByText("3 of 7 passed")).toBeVisible();
    const compare = cleo.page.getByRole("region", { name: "Compare the instructions" });
    await expect(compare).toContainText("•••9082");
    await expect(compare).toContainText("•••4417");
    await expect(compare).toContainText(`Verified by phone, ${VERIFIED_ON}`);
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await expect(cleo.page.getByText("Release is locked until the checks pass.")).toBeVisible();

    // A number that is not on file does not count, and the new account stays unverified.
    await cleo.page.getByLabel("Number you dialled").fill(OTHER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(refusal(cleo.page, "does not count yet")).toBeVisible();
    await expect(checksCard(cleo.page).getByText("Failed")).toHaveCount(1);
    await expect(
      cleo.page.getByRole("button", { name: "Verify the new instructions" }),
    ).toHaveCount(0);

    // The number on file does. Then the new account is verified.
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE_TYPED);
    await cleo.page.getByLabel("Call notes").fill("Spoke with a payoff specialist");
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await cleo.page.getByRole("button", { name: "Verify the new instructions" }).click();
    await expect(cleo.page.getByText(/Verified by phone, \w{3} \d+, \d{4}/).first()).toBeVisible();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    expect(await mainText(cleo.page)).not.toContain(VERIFIED_ON);

    // Pat prepares the release. Pat asked for it, so Pat can never approve it.
    await openRelease(pat.page, address);
    await pat.page.getByRole("button", { name: "Ask for the release" }).click();
    await expect(pat.page.getByText("Asked by Pat Example. Approved by no one yet.")).toBeVisible();
    await expect(pat.page.getByRole("button", { name: "Approve as Pat" })).toBeDisabled();
    await expect(
      pat.page.getByText("Pat asked for this release, so Pat cannot approve it."),
    ).toBeVisible();
    await forcePress(pat.page, "Approve as Pat");
    await expect(refusal(pat.page, "A processor cannot approve a money-release")).toBeVisible();

    // Cleo approves once. One approver is not enough, and she cannot approve twice.
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("Approved by Cleo Example.")).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Approve as Cleo" })).toBeDisabled();
    await expect(cleo.page.getByText("Cleo has already approved.")).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await forcePress(cleo.page, "Approve as Cleo");
    await expect(refusal(cleo.page, "You have already approved this")).toBeVisible();
    await forcePress(cleo.page, "Authorise release");
    await expect(refusal(cleo.page, "Every check has to pass")).toBeVisible();

    // Max is the second, different approver. Now every check passes and the release is open.
    await openRelease(max.page, address);
    await expect(max.page.getByText("Approved by Cleo Example.")).toBeVisible();
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByRole("heading", { name: "Ready to authorise" })).toBeVisible();
    await expect(max.page.getByText("2 of 2 approved.")).toBeVisible();

    // Pat prepared it, so Pat cannot authorise it. Max can, once, and nothing is sent from here.
    await openRelease(pat.page, address);
    await expect(pat.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await forcePress(pat.page, "Authorise release");
    await expect(
      refusal(pat.page, /cannot authorise a release|prepared this release/),
    ).toBeVisible();
    const outside: string[] = [];
    max.page.on("request", (request) => {
      if (new URL(request.url()).origin !== new URL(BASE_URL).origin) outside.push(request.url());
    });
    await max.page.getByRole("button", { name: "Authorise release" }).click();
    const done = max.page
      .locator("main")
      .getByRole("status")
      .filter({ hasText: "Release authorised. Funds are sent by the bank portal." });
    await expect(done).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toHaveCount(0);
    expect(outside, "authorising must not call anything outside the app").toEqual([]);
    // Cleo's page is older than that. Pressing Authorise on it does not authorise a second time.
    await cleo.page.getByRole("button", { name: "Authorise release" }).click();
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toHaveCount(0);

    // The saved workspace remembers: a new browser, a new person, and a reload all say the same.
    const ada = await personSession(browser, testInfo, "manager", `/money?file=${slugOf(address)}`);
    await expect(ada.page.getByRole("link", { name: new RegExp(address) })).toContainText(
      "Release authorised",
    );
    await expect(ada.page.getByText("2 of 2 approved.")).toBeVisible();
    await max.page.reload();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toHaveCount(0);

    // Every step is on the file's audit trail, with who did it. Nothing was marked as sent.
    await cleo.page.goto(`/files/${slugOf(address)}`);
    const activity = cleo.page.getByRole("region", { name: "Activity" });
    const row = (who: string, text: string | RegExp) =>
      activity.getByRole("listitem").filter({ hasText: who }).filter({ hasText: text });
    await expect(
      row(NAMES.closer, "Recorded a call-back: called a number that is NOT on file"),
    ).toHaveCount(1);
    await expect(row(NAMES.closer, "Recorded a call-back: called a number on file")).toHaveCount(1);
    await expect(
      row(NAMES.closer, "Noted from the call: Spoke with a payoff specialist."),
    ).toHaveCount(1);
    await expect(
      row(NAMES.closer, "Verified new payment instructions: account ending 4417"),
    ).toHaveCount(1);
    await expect(row(NAMES.processor, "Asked for approval")).toHaveCount(1);
    await expect(row(NAMES.closer, "Approved (pending 1/2)")).toHaveCount(1);
    await expect(row(NAMES.manager, "Approved (approved 2/2)")).toHaveCount(1);
    await expect(row(NAMES.manager, "Authorised the release of the payoff")).toHaveCount(1);
    await expect(activity.getByText(/sent/i)).toHaveCount(0);
    expect(await mainText(cleo.page)).not.toContain(DEMO_DAY);
    // The saved chain still links, event to event, after all those saves.
    await cleo.page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(
      cleo.page.getByText(/The audit chain is intact\. All \d+ events link/),
    ).toBeVisible();

    // Money on the release screen is whole cents, with no float artefacts, and no demo day.
    await openRelease(cleo.page, address);
    const money = await mainText(cleo.page);
    expect(money).toContain(PAYOFF_TOTAL);
    expect(money).not.toMatch(/\$[\d,]+\.\d{3,}|\$[\d,]+\.\d(?!\d)|NaN|undefined/);
    expect(money).not.toContain(DEMO_DAY);
    for (const session of [cleo, pat, max, ada]) await session.context.close();
  });
});

test.describe("what a held or blocked release refuses", () => {
  test("a held wire cannot be asked for, approved or authorised, even by a press the page switched off", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Cinder", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    await seedRelease(
      await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }),
      HELD_WIRE,
    );
    await openRelease(cleo.page, address);

    await forcePress(cleo.page, "Authorise release");
    await expect(
      refusal(cleo.page, "Every check has to pass before a release can be authorised"),
    ).toBeVisible();
    await expect(cleo.page.getByText("Release authorised.")).toHaveCount(0);

    // Nobody has asked for a release, and the checks are not passing, so there is nothing to approve.
    await expect(cleo.page.getByRole("button", { name: "Ask for the release" })).toHaveCount(0);
    await expect(cleo.page.getByRole("button", { name: "Approve as Cleo" })).toHaveCount(0);
    await cleo.context.close();
  });

  test("a role comes from the signed-in person: Act as is off, and a forged cookie changes nothing", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Linden", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const pat = await personSession(browser, testInfo, "processor");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    // Verified by phone already, so the closer can ask for the release and a processor then cannot approve.
    await seedRelease(fileId, {
      ...HELD_WIRE,
      requested: HELD_WIRE.verified,
      changePending: false,
    });
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByText("5 of 7 passed")).toBeVisible();
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await cleo.page.getByRole("button", { name: "Ask for the release" }).click();
    await expect(cleo.page.getByText("Asked by Cleo Example.")).toBeVisible();
    // A closer may approve, but not a release she asked for herself.
    await expect(
      cleo.page.getByText("Cleo asked for this release, so Cleo cannot approve it."),
    ).toBeVisible();
    await forcePress(cleo.page, "Approve as Cleo");
    await expect(refusal(cleo.page, "You cannot approve your own request")).toBeVisible();

    // Pat is a processor. A cookie that says "manager" (the demo's Act as) is not even read.
    await pat.context.addCookies([
      { name: "clearfile-acting-as", value: "manager", url: BASE_URL },
    ]);
    await openRelease(pat.page, address);
    await expect(pat.page.getByRole("heading", { name: /Acting as/ })).toHaveCount(0);
    await expect(pat.page.getByRole("form", { name: "Choose who you are acting as" })).toHaveCount(
      0,
    );
    await expect(pat.page.getByRole("button", { name: "Approve as Pat" })).toBeDisabled();
    await expect(pat.page.getByText("A processor cannot approve a release.")).toBeVisible();
    await forcePress(pat.page, "Approve as Pat");
    await expect(refusal(pat.page, "A processor cannot approve a money-release")).toBeVisible();
    await pat.page.goto("/settings");
    await expect(pat.page.getByRole("heading", { name: "Signed in as Pat Example" })).toBeVisible();
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByText("Approved by no one yet.")).toBeVisible();
    for (const session of [cleo, pat]) await session.context.close();
  });

  test("the payoff stays unknown, never zero, until a payoff letter is read", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same figures on every screen size.");
    const address = freshAddress("Sorrel", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const known = freshAddress("Tamarack", testInfo);
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), {
      ...HELD_WIRE,
      payoff: false,
    });
    await seedRelease(
      await typeAFile(cleo.page, { address: known, closingDate: CLOSING_DATE }),
      HELD_WIRE,
    );

    await openRelease(cleo.page, address);
    const row = cleo.page.getByRole("link", { name: new RegExp(address) });
    await expect(row).toContainText("Not confirmed");
    await expect(row).not.toContainText("$0");
    const payment = cleo.page.getByRole("region", { name: "Payment for this closing" });
    await expect(payment).toContainText("unknown");
    await expect(payment).toContainText("The payoff letter has not been confirmed");
    await expect(payment).not.toContainText("$0");
    await cleo.page.goto(`/files/${slugOf(address)}/settlement`);
    const payoff = cleo.page.getByRole("region", { name: "Payoff" });
    await expect(payoff).toContainText("unknown");
    await expect(payoff).not.toContainText("$0");

    // The file whose letter was read shows the exact total, in whole cents, with no float artefacts.
    await openRelease(cleo.page, known);
    await expect(cleo.page.getByRole("link", { name: new RegExp(known) })).toContainText(
      PAYOFF_TOTAL,
    );
    await expect(payment).toContainText(PAYOFF_TOTAL);
    await cleo.page.goto(`/files/${slugOf(known)}/settlement`);
    await expect(cleo.page.getByRole("region", { name: "Payoff" })).toContainText(PAYOFF_TOTAL);
    expect(await mainText(cleo.page)).not.toMatch(/\$[\d,]+\.\d{3,}|NaN|undefined|e\+\d/);
    await cleo.context.close();
  });
});

test.describe("settlement figures nobody has read", () => {
  test("show unknown, never $0.00, and keep sign-off closed", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same figures on every screen size.");
    const address = freshAddress("Poplar", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    await typeAFile(cleo.page, { address });
    await cleo.page.goto(`/files/${slugOf(address)}/settlement`);
    await expect(cleo.page.getByText("The fees have not been read yet")).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Sign off settlement" })).toBeDisabled();
    // Everything above the trust account is a figure that nothing has supplied: unknown, not zero.
    const text = await mainText(cleo.page);
    const figures = text.slice(0, text.indexOf("Three-way trust reconciliation"));
    expect(figures).toContain("Unknown");
    expect(figures).not.toMatch(/\$\s?0(\.00)?\b/);
    await expect(cleo.page.getByText("Closes Not set yet")).toBeVisible();
    await cleo.context.close();
  });
});

test.describe("on a phone", () => {
  test("the approval screens fit 390px, have touch-sized buttons, and a manager can approve", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "Phone only.");
    const address = freshAddress("Juniper", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const pat = await personSession(browser, testInfo, "processor");
    const max = await personSession(browser, testInfo, "manager");
    const verified = { ...HELD_WIRE, requested: HELD_WIRE.verified, changePending: false };
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), verified);

    const fits = async (session: { page: Page }, label: string) => {
      const { page } = session;
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${label} is wider than the phone`,
      ).toBeLessThanOrEqual(390);
      for (const button of await page.locator("main").getByRole("button").all()) {
        if (!(await button.isVisible())) continue;
        expect((await button.boundingBox())?.height ?? 0, label).toBeGreaterThanOrEqual(44);
      }
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(results.violations.map((v) => `${label} ${v.id}`)).toEqual([]);
    };

    await openRelease(cleo.page, address);
    await fits(cleo, "held");
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await openRelease(pat.page, address);
    await pat.page.getByRole("button", { name: "Ask for the release" }).click();
    await expect(pat.page.getByText("Asked by Pat Example")).toBeVisible();
    await fits(pat, "asked");
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: /^Approve as/ }).click();
    await expect(cleo.page.getByText("1 of 2 approved.")).toBeVisible();
    await openRelease(max.page, address);
    await fits(max, "one approval in");
    await max.page.getByRole("button", { name: /^Approve as/ }).click();
    await expect(max.page.getByRole("heading", { name: "Ready to authorise" })).toBeVisible();
    await fits(max, "ready");
    await max.page.getByRole("button", { name: "Authorise release" }).click();
    await expect(
      max.page.getByText("Release authorised. Funds are sent by the bank portal.").first(),
    ).toBeVisible();
    await fits(max, "authorised");
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});
