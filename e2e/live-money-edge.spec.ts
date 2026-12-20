import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  BASE_URL,
  CLOSING_DATE,
  checksCard,
  DEMO_DAY,
  forcePress,
  freshAddress,
  HELD_WIRE,
  LENDER_PHONE,
  mainText,
  OTHER_PHONE,
  openRelease,
  PAYOFF_TOTAL,
  personSession,
  ROUTING_BAD,
  refusal,
  seedRelease,
  slugOf,
  typeAFile,
  wireChangeArrives,
} from "./live-money-fixtures";
import { addPerson, freshEmail, personRow } from "./people-fixtures";

// Edge cases of the money release in a live workspace (see live-money.spec.ts for the main path).

test.use({ baseURL: BASE_URL });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const CONFLICT = "Someone else changed this file a moment ago. Reload and try again.";
/** A file whose instructions were verified by phone already, so only the call and the approvals remain. */
const VERIFIED = { ...HELD_WIRE, requested: HELD_WIRE.verified, changePending: false };

type Session = { page: Page; context: BrowserContext };

/** The call is recorded and the processor asks for the release: two approvers are now needed. */
async function askedForRelease(cleo: Session, pat: Session, address: string): Promise<void> {
  await openRelease(cleo.page, address);
  await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
  await cleo.page.getByRole("button", { name: "Record the call" }).click();
  await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
  await openRelease(pat.page, address);
  await pat.page.getByRole("button", { name: "Ask for the release" }).click();
  await expect(pat.page.getByText("Asked by Pat Example")).toBeVisible();
}

/** Remembers the request a button sends (and stops it), so it can be sent again, many times. */
async function captureAction(page: Page, press: () => Promise<void>) {
  let sent: { url: string; headers: Record<string, string>; body: Buffer } | undefined;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const body = request.postDataBuffer();
    if (
      sent === undefined &&
      request.method() === "POST" &&
      body &&
      request.headers()["next-action"]
    ) {
      sent = { url: request.url(), headers: request.headers(), body };
      await route.abort();
    } else await route.continue();
  });
  await press();
  await expect.poll(() => sent !== undefined).toBe(true);
  await page.unroute("**/*");
  const captured = sent;
  if (captured === undefined) throw new Error("no action was sent");
  /** Sends the same press again from another person's browser. What comes back is the answer. */
  return async (context: BrowserContext): Promise<{ ok: boolean; message: string }> => {
    const response = await context.request.post(captured.url, {
      headers: {
        "content-type": captured.headers["content-type"] ?? "",
        accept: "text/x-component",
        "next-action": captured.headers["next-action"] ?? "",
      },
      data: captured.body,
    });
    const text = await response.text();
    const answer = /"ok":(true|false),"tone":"\w+","message":"([^"]*)"/.exec(text);
    return {
      ok: answer?.[1] === "true",
      message: answer?.[2] ?? `no answer (${response.status()})`,
    };
  };
}

test.describe("a payee that was never verified", () => {
  test("is verified by a call to a number on file, and then can reach seven of seven on the screen", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Sycamore", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/money"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    // A first payoff letter was read: instructions are asked for, and nobody has ever verified any.
    await seedRelease(fileId, {
      ...HELD_WIRE,
      verified: null,
      requested: HELD_WIRE.requested,
      changePending: false,
    });

    await openRelease(cleo.page, address);
    const compare = cleo.page.getByRole("region", { name: "Compare the instructions" });
    await expect(compare).toContainText("None verified");
    await expect(compare).toContainText("•••4417");
    await expect(cleo.page.getByText("3 of 7 passed")).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();

    // A call to a number that is not on file does not unlock anything.
    await cleo.page.getByLabel("Number you dialled").fill(OTHER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(refusal(cleo.page, "does not count yet")).toBeVisible();
    await expect(
      cleo.page.getByRole("button", { name: "Verify the new instructions" }),
    ).toHaveCount(0);

    // A call to the number on file does: the first instructions can now be verified.
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    const verify = cleo.page.getByRole("button", { name: "Verify the new instructions" });
    await expect(verify).toBeEnabled();
    await verify.click();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await expect(compare).not.toContainText("None verified");
    await expect(compare).toContainText("•••4417");

    // The rest of the release is unchanged: Pat asks, Cleo and Max approve, and it opens.
    await openRelease(pat.page, address);
    await pat.page.getByRole("button", { name: "Ask for the release" }).click();
    await expect(pat.page.getByText("Asked by Pat Example")).toBeVisible();
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toBeEnabled();
    for (const session of [cleo, pat, max]) await session.context.close();
  });

  test("stays held until it is verified: asking for the release is refused before the call", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Tupelo", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), {
      ...HELD_WIRE,
      verified: null,
      requested: HELD_WIRE.requested,
      changePending: false,
    });
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByRole("button", { name: "Ask for the release" })).toHaveCount(0);
    await expect(cleo.page.getByText("Release is locked until the checks pass.")).toBeVisible();
    await forcePress(cleo.page, "Authorise release");
    await expect(
      refusal(cleo.page, "Every check has to pass before a release can be authorised"),
    ).toBeVisible();
    await cleo.context.close();
  });
});

test.describe("a change of wire instructions", () => {
  test("after the phone check it holds the release again, and the old call does not count", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Quince", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/money"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await seedRelease(fileId, VERIFIED);
    await askedForRelease(cleo, pat, address);
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: /^Approve as/ }).click();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: /^Approve as/ }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toBeEnabled();

    // A lender's email asks for a different account. Nothing is authorised yet, so the page goes back to held.
    await wireChangeArrives(fileId, { routing: "135792461", last4: "7731" });
    await openRelease(max.page, address);
    await expect(max.page.getByText("4 of 7 passed")).toBeVisible();
    await expect(checksCard(max.page)).toContainText(
      "Instructions changed since they were last verified",
    );
    await expect(checksCard(max.page)).toContainText(
      "The call-back was made before the latest change",
    );
    await expect(max.page.getByText("•••7731")).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await forcePress(max.page, "Authorise release");
    await expect(
      refusal(max.page, "Every check has to pass before a release can be authorised"),
    ).toBeVisible();
    await expect(max.page.getByText("Release authorised.")).toHaveCount(0);
    for (const session of [cleo, pat, max]) await session.context.close();
  });

  test("a new account that is called about and verified voids both approvals: they have to be given again", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Hawthorn", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/money"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    const fileId = await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE });
    await seedRelease(fileId, VERIFIED);
    await askedForRelease(cleo, pat, address);
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByText("2 of 2 approved.")).toBeVisible();

    // A new account arrives, a person phones the number on file, and the new account is verified.
    await wireChangeArrives(fileId, { routing: "135792461", last4: "7731" });
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByText("4 of 7 passed")).toBeVisible();
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await cleo.page.getByRole("button", { name: "Verify the new instructions" }).click();

    // Every other check passes again, but the two approvals were for the old account. They do not come back.
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await expect(cleo.page.getByText("0 of 2 approved.")).toBeVisible();
    await expect(
      cleo.page.getByText(
        "Cleo Example's approval no longer counts: Cleo approved different payment instructions, not the ones verified now.",
      ),
    ).toBeVisible();
    await expect(
      cleo.page.getByText(
        "Max Example's approval no longer counts: Max approved different payment instructions, not the ones verified now.",
      ),
    ).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await forcePress(cleo.page, "Authorise release");
    await expect(
      refusal(cleo.page, "Every check has to pass before a release can be authorised"),
    ).toBeVisible();
    await expect(cleo.page.getByText("Release authorised.")).toHaveCount(0);

    // Fresh approvals, for the new account, open it again.
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("1 of 2 approved.")).toBeVisible();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByText("2 of 2 approved.")).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toBeEnabled();
    for (const session of [cleo, pat, max]) await session.context.close();
  });

  test("a routing number that fails its check digit is reported, never repaired, and blocks the request", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Rowan", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const bad = { routing: ROUTING_BAD, last4: "9082" };
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), {
      ...VERIFIED,
      verified: bad,
      requested: bad,
    });
    await openRelease(cleo.page, address);
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("5 of 7 passed")).toBeVisible();
    await expect(checksCard(cleo.page)).toContainText(
      "Routing number fails the check digit; it was not changed",
    );
    await expect(checksCard(cleo.page)).toContainText(
      "Get a correct routing number from the lender. It is never repaired here.",
    );
    await expect(cleo.page.getByRole("button", { name: "Ask for the release" })).toBeDisabled();
    await forcePress(cleo.page, "Ask for the release");
    await expect(
      refusal(cleo.page, "Not yet. Get a correct routing number from the lender"),
    ).toBeVisible();
    await expect(cleo.page.getByText("Asked by")).toHaveCount(0);
    await cleo.context.close();
  });
});

test.describe("a file with no closing date", () => {
  test("cannot be released, shows no made-up date, and is unlocked only when a person types the date", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Elder", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    const fileId = await typeAFile(cleo.page, { address });
    // No payoff letter is read here: a file with a reading is settled on the review screen, not the typed form.
    await seedRelease(fileId, { ...VERIFIED, payoff: false });
    await openRelease(cleo.page, address);
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("5 of 7 passed")).toBeVisible();
    await expect(checksCard(cleo.page)).toContainText("The CD receipt or closing date is unknown");
    const ask = cleo.page.getByRole("button", { name: "Ask for the release" });
    await expect(ask).toBeDisabled();
    await expect(
      cleo.page.getByText(/Wait for the three-business-day Closing Disclosure clock/).first(),
    ).toBeVisible();
    await forcePress(cleo.page, "Ask for the release");
    await expect(refusal(cleo.page, "Not yet. Wait for the three-business-day")).toBeVisible();
    await expect(cleo.page.getByText("Asked by")).toHaveCount(0);
    await cleo.page.goto(`/files/${slugOf(address)}/settlement`);
    await expect(cleo.page.getByText("Closes Not set yet")).toBeVisible();
    for (const page of [cleo.page]) {
      const text = await mainText(page);
      expect(text).not.toMatch(/2099|Dec 31/);
    }

    // The person types the closing date. Only then is the Closing Disclosure check met.
    await cleo.page.goto(`/files/new?file=${fileId}`);
    await cleo.page.waitForLoadState("networkidle");
    await cleo.page.getByLabel("Closing date").fill(CLOSING_DATE);
    const saved = cleo.page.waitForResponse((r) => r.request().method() === "POST");
    await cleo.page.getByRole("button", { name: "Save details" }).click();
    await saved;
    // Saving the typed form rewrites the buyer and seller only, and it drops the lender that this
    // test's seed added by hand. So the seed is put back (and the call made again) before looking.
    await seedRelease(fileId, { ...VERIFIED, payoff: false });
    await openRelease(cleo.page, address);
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Ask for the release" })).toBeEnabled();
    await cleo.context.close();
  });
});

test.describe("two people at once", () => {
  test("only one authorisation is recorded, and the others are told why", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Hazel", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/money"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: /^Approve as/ }).click();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: /^Approve as/ }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await openRelease(cleo.page, address);

    // Both can see an open button. Press it six times at once, three from each person's session.
    const again = await captureAction(max.page, () =>
      max.page.getByRole("button", { name: "Authorise release" }).click(),
    );
    const answers = await Promise.all(
      [cleo, max, cleo, max, cleo, max].map((session) => again(session.context)),
    );
    expect(answers.filter((a) => a.ok)).toHaveLength(1);
    for (const answer of answers.filter((a) => !a.ok)) {
      expect([CONFLICT, "Release authorised. Funds are sent by the bank portal."]).toContain(
        answer.message,
      );
    }

    // One release is on the audit trail, not two, and the screen says so.
    await cleo.page.goto(`/files/${slugOf(address)}`);
    const activity = cleo.page.getByRole("region", { name: "Activity" });
    await expect(
      activity.getByRole("listitem").filter({ hasText: "Authorised the release of the payoff" }),
    ).toHaveCount(1);
    await openRelease(pat.page, address);
    await expect(
      pat.page.getByText("Release authorised. Funds are sent by the bank portal.").first(),
    ).toBeVisible();
    for (const session of [cleo, pat, max]) await session.context.close();
  });

  test("one person cannot approve twice, and two approvers at once are counted once each", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Aspen", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/money"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);
    await openRelease(max.page, address);
    const again = await captureAction(max.page, () =>
      max.page.getByRole("button", { name: /^Approve as/ }).click(),
    );

    // Cleo and Max both approve, three presses each, all at once. Each counts once, at most.
    const answers = await Promise.all(
      [cleo, max, cleo, max, cleo, max].map((session) => again(session.context)),
    );
    expect(answers.filter((a) => a.ok).length).toBeGreaterThanOrEqual(1);
    expect(answers.filter((a) => a.ok).length).toBeLessThanOrEqual(2);
    for (const answer of answers.filter((a) => !a.ok)) {
      expect([CONFLICT, "You have already approved this", "Already approved"]).toContain(
        answer.message,
      );
    }
    // Whoever lost a race is told to reload and try again, so each person does what a person would:
    // reload, press Approve if it is still open, wait for the answer, and look again. The
    // processor's own fresh page decides when it is done. Two different people end up approving, no more.
    await expect(async () => {
      await openRelease(pat.page, address);
      if (await pat.page.getByText("2 of 2 approved.").isVisible()) return;
      for (const session of [cleo, max]) {
        await openRelease(session.page, address);
        const approve = session.page.getByRole("button", { name: /^Approve as/ });
        if ((await approve.count()) === 0 || !(await approve.isEnabled())) continue;
        const answered = session.page.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            response.request().headers()["next-action"] !== undefined,
        );
        await approve.click();
        await answered;
      }
      throw new Error("not both approved yet: reload and look again");
    }).toPass({ timeout: 30_000, intervals: [250, 500, 1000] });
    await openRelease(pat.page, address);
    await expect(pat.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(pat.page.getByText("2 of 2 approved.")).toBeVisible();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("a person who is removed", () => {
  test("cannot act any more, even with a request their browser sent a moment before", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Birch", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/settings"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);

    // Ada is added as a manager would, signs in and has the approve button in front of her.
    const email = freshEmail("ada-money", testInfo.project.name);
    const password = await addPerson(max.page, { name: "Ada Example", email, role: "Closer" });
    const ada = await browser.newContext({ baseURL: BASE_URL });
    const adaPage = await ada.newPage();
    await adaPage.goto(`/login?next=${encodeURIComponent(`/money?file=${slugOf(address)}`)}`);
    await adaPage.getByLabel("Email").fill(email);
    await adaPage.getByLabel("Password", { exact: true }).fill(password);
    await adaPage.getByRole("button", { name: "Sign in" }).click();
    await expect(adaPage.getByRole("heading", { level: 2, name: address })).toBeVisible();
    const again = await captureAction(adaPage, () =>
      adaPage.getByRole("button", { name: /^Approve as/ }).click(),
    );

    // Max removes her. Her next request, and her open page, are turned away and nothing is approved.
    await personRow(max.page, email).getByRole("button", { name: "Remove Ada Example" }).click();
    await personRow(max.page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(max.page, email)).toHaveCount(0);
    const answer = await again(ada);
    expect(answer).toEqual({ ok: false, message: expect.stringContaining("no answer") });
    await adaPage.reload();
    await expect(adaPage).toHaveURL(/\/login/);
    await openRelease(pat.page, address);
    await expect(pat.page.getByText("Asked by Pat Example. Approved by no one yet.")).toBeVisible();
    await expect(pat.page.getByText("6 of 7 passed")).toBeVisible();
    await ada.close();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("two people with the same role", () => {
  test("a second closer sees her own approval and abilities, not the first closer's", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Willow", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/settings"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("Approved by Cleo Example.")).toBeVisible();

    // Ada is a second closer. Cleo is the first person with that role, so she must not stand in for Ada.
    const email = freshEmail("ada-closer", testInfo.project.name);
    const password = await addPerson(max.page, { name: "Ada Example", email, role: "Closer" });
    const ada = await browser.newContext({ baseURL: BASE_URL });
    const adaPage = await ada.newPage();
    await adaPage.goto(`/login?next=${encodeURIComponent(`/money?file=${slugOf(address)}`)}`);
    await adaPage.getByLabel("Email").fill(email);
    await adaPage.getByLabel("Password", { exact: true }).fill(password);
    await adaPage.getByRole("button", { name: "Sign in" }).click();
    await expect(adaPage.getByRole("heading", { level: 2, name: address })).toBeVisible();
    await expect(adaPage.getByText("Approved by Cleo Example.")).toBeVisible();
    await expect(adaPage.getByRole("button", { name: "Approve as Ada" })).toBeEnabled();
    await expect(adaPage.getByRole("button", { name: "Approve as Cleo" })).toHaveCount(0);
    await expect(adaPage.getByText("Cleo has already approved.")).toHaveCount(0);
    await expect(adaPage.getByText("Ada has already approved.")).toHaveCount(0);
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByRole("button", { name: "Approve as Cleo" })).toBeDisabled();
    await expect(cleo.page.getByText("Cleo has already approved.")).toBeVisible();

    // Her approval is her own: it counts as the second one, so Cleo's did not stand in for it.
    await adaPage.getByRole("button", { name: "Approve as Ada" }).click();
    await expect(adaPage.getByText("7 of 7 passed")).toBeVisible();
    await expect(adaPage.getByText("2 of 2 approved.")).toBeVisible();
    await expect(adaPage.getByRole("button", { name: "Authorise release" })).toBeEnabled();
    await ada.close();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("a person who approved and is then removed", () => {
  test("no longer counts toward the two approvals, and the page says so", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Alder", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/settings"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);

    // Ada is added, and approves: one of two.
    const email = freshEmail("ada-removed", testInfo.project.name);
    const password = await addPerson(max.page, { name: "Ada Example", email, role: "Closer" });
    const ada = await browser.newContext({ baseURL: BASE_URL });
    const adaPage = await ada.newPage();
    await adaPage.goto(`/login?next=${encodeURIComponent(`/money?file=${slugOf(address)}`)}`);
    await adaPage.getByLabel("Email").fill(email);
    await adaPage.getByLabel("Password", { exact: true }).fill(password);
    await adaPage.getByRole("button", { name: "Sign in" }).click();
    await expect(adaPage.getByRole("heading", { level: 2, name: address })).toBeVisible();
    await adaPage.getByRole("button", { name: "Approve as Ada" }).click();
    await expect(adaPage.getByText("1 of 2 approved.")).toBeVisible();

    // Max removes her. Her approval is still on the request, but it no longer counts.
    await personRow(max.page, email).getByRole("button", { name: "Remove Ada Example" }).click();
    await personRow(max.page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(max.page, email)).toHaveCount(0);
    await openRelease(pat.page, address);
    await expect(pat.page.getByText("Approved by no one yet.")).toBeVisible();
    await expect(pat.page.getByText("0 of 2 approved.")).toBeVisible();
    await expect(
      pat.page.getByText(
        "Ada Example's approval no longer counts: Ada is no longer in the office.",
      ),
    ).toBeVisible();

    // Cleo approves. That is one approval that counts, not two: the release stays held.
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("1 of 2 approved.")).toBeVisible();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();
    await expect(cleo.page.getByText("Approved by Cleo Example.")).toBeVisible();
    await expect(cleo.page.getByText(/no longer counts/)).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await forcePress(cleo.page, "Authorise release");
    await expect(
      refusal(cleo.page, "Every check has to pass before a release can be authorised"),
    ).toBeVisible();

    // A second person who counts opens it.
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await expect(max.page.getByText("2 of 2 approved.")).toBeVisible();
    await ada.close();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("a person who is removed and added again with the same email", () => {
  test("does not get an earlier approval back, and has to approve again", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Birch", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/settings"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await askedForRelease(cleo, pat, address);

    const email = freshEmail("ada-readded", testInfo.project.name);
    const signIn = async (password: string) => {
      const context = await browser.newContext({ baseURL: BASE_URL });
      const page = await context.newPage();
      await page.goto(`/login?next=${encodeURIComponent(`/money?file=${slugOf(address)}`)}`);
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("heading", { level: 2, name: address })).toBeVisible();
      return { context, page };
    };
    const first = await signIn(
      await addPerson(max.page, { name: "Ada Example", email, role: "Closer" }),
    );
    await first.page.getByRole("button", { name: "Approve as Ada" }).click();
    await expect(first.page.getByText("1 of 2 approved.")).toBeVisible();
    await first.context.close();

    // Removed, then added again with the same email: the same person to the page, not to the record.
    await max.page.goto("/settings");
    await personRow(max.page, email).getByRole("button", { name: "Remove Ada Example" }).click();
    await personRow(max.page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(max.page, email)).toHaveCount(0);
    // A fresh page, so the earlier temporary password is not read again.
    await max.page.goto("/settings");
    const again = await signIn(
      await addPerson(max.page, { name: "Ada Example", email, role: "Closer" }),
    );
    await expect(again.page.getByText("0 of 2 approved.")).toBeVisible();
    await expect(
      again.page.getByText(
        "Ada Example's approval no longer counts: Ada was removed and added again since approving, so it has to be given again.",
      ),
    ).toBeVisible();

    // She approves again, and now it counts. With Cleo that is two.
    await again.page.getByRole("button", { name: "Approve as Ada" }).click();
    await expect(again.page.getByText("1 of 2 approved.")).toBeVisible();
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("7 of 7 passed")).toBeVisible();
    await again.context.close();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("a person who asked for the release and is then removed", () => {
  test("leaves a request that others cannot finish: it has to be asked for again", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same server rules on every screen size.");
    const address = freshAddress("Cedar", testInfo);
    const [cleo, pat, max] = await Promise.all(
      (["closer", "processor", "manager"] as const).map((role) =>
        personSession(browser, testInfo, role, role === "closer" ? "/files/new" : "/settings"),
      ),
    );
    if (!cleo || !pat || !max) throw new Error("sessions");
    await seedRelease(await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }), VERIFIED);
    await openRelease(cleo.page, address);
    await cleo.page.getByLabel("Number you dialled").fill(LENDER_PHONE);
    await cleo.page.getByRole("button", { name: "Record the call" }).click();
    await expect(cleo.page.getByText("6 of 7 passed")).toBeVisible();

    // Pia, a processor added in the app, asks for the release. Cleo approves it.
    const email = freshEmail("pia-removed", testInfo.project.name);
    const password = await addPerson(max.page, { name: "Pia Example", email, role: "Processor" });
    const pia = await browser.newContext({ baseURL: BASE_URL });
    const piaPage = await pia.newPage();
    await piaPage.goto(`/login?next=${encodeURIComponent(`/money?file=${slugOf(address)}`)}`);
    await piaPage.getByLabel("Email").fill(email);
    await piaPage.getByLabel("Password", { exact: true }).fill(password);
    await piaPage.getByRole("button", { name: "Sign in" }).click();
    await piaPage.getByRole("button", { name: "Ask for the release" }).click();
    await expect(piaPage.getByText("Asked by Pia Example")).toBeVisible();
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await expect(cleo.page.getByText("1 of 2 approved.")).toBeVisible();

    // Max removes Pia. Her request is not shown as a request, and Max cannot finish it.
    await personRow(max.page, email).getByRole("button", { name: "Remove Pia Example" }).click();
    await personRow(max.page, email).getByRole("button", { name: "Yes, remove" }).click();
    await expect(personRow(max.page, email)).toHaveCount(0);
    await openRelease(max.page, address);
    await expect(
      max.page.getByText(
        "The release request from Pia Example no longer counts: Pia is no longer in the office, so the release has to be asked for again.",
      ),
    ).toBeVisible();
    await expect(max.page.getByRole("button", { name: "Approve as Max" })).toHaveCount(0);
    await expect(max.page.getByRole("button", { name: "Authorise release" })).toBeDisabled();
    await expect(max.page.getByText("6 of 7 passed")).toBeVisible();

    // Pat asks again. That is a new request: Cleo's old yes is not carried over.
    await openRelease(pat.page, address);
    await pat.page.getByRole("button", { name: "Ask for the release" }).click();
    await expect(pat.page.getByText("Asked by Pat Example")).toBeVisible();
    await expect(pat.page.getByText("0 of 2 approved.")).toBeVisible();
    await openRelease(cleo.page, address);
    await cleo.page.getByRole("button", { name: "Approve as Cleo" }).click();
    await openRelease(max.page, address);
    await max.page.getByRole("button", { name: "Approve as Max" }).click();
    await expect(max.page.getByText("7 of 7 passed")).toBeVisible();
    await pia.close();
    for (const session of [cleo, pat, max]) await session.context.close();
  });
});

test.describe("the money screen in a live office", () => {
  test("never says it is a demo and never offers to start a demo over", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Same page on every screen size.");
    const address = freshAddress("Magnolia", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    await seedRelease(
      await typeAFile(cleo.page, { address, closingDate: CLOSING_DATE }),
      HELD_WIRE,
    );
    await openRelease(cleo.page, address);
    await expect(cleo.page.getByRole("heading", { level: 2, name: address })).toBeVisible();
    await expect(cleo.page.getByRole("button", { name: "Start the demo over" })).toHaveCount(0);
    expect(await mainText(cleo.page)).not.toMatch(/demo workspace|sample files|demo over/i);
    await cleo.context.close();
  });
});

test.describe("the money screens, looked at as a whole", () => {
  test("have no accessibility violations and show no demo date, no made-up closing date and whole cents", async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Phone has its own check.");
    const held = freshAddress("Maple", testInfo);
    const cleo = await personSession(browser, testInfo, "closer", "/files/new");
    await seedRelease(
      await typeAFile(cleo.page, { address: held, closingDate: CLOSING_DATE }),
      HELD_WIRE,
    );
    const open = freshAddress("Cedar", testInfo);
    await seedRelease(await typeAFile(cleo.page, { address: open }), {
      ...HELD_WIRE,
      payoff: false,
    });

    const pages = [
      `/money?file=${slugOf(held)}`,
      `/money?file=${slugOf(open)}`,
      `/files/${slugOf(held)}/settlement`,
      `/files/${slugOf(open)}/settlement`,
    ];
    for (const path of pages) {
      await cleo.page.goto(path);
      await expect(cleo.page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const results = await new AxeBuilder({ page: cleo.page }).withTags(TAGS).analyze();
      expect(
        results.violations.map(
          (v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`,
        ),
      ).toEqual([]);
      const text = await mainText(cleo.page);
      expect(text, path).not.toContain(DEMO_DAY);
      expect(text, path).not.toMatch(/2099/);
      expect(text, path).not.toMatch(/\$[\d,]+\.\d{3,}|\$[\d,]+\.\d(?!\d)|NaN|undefined|e\+\d/);
    }
    await cleo.page.goto(pages[0] ?? "/money");
    await expect(cleo.page.getByText(PAYOFF_TOTAL).first()).toBeVisible();
    await cleo.context.close();
  });
});
