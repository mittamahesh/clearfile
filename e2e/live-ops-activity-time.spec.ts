import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  dayIn,
  shortDate,
  signInOn,
  startTypedFile,
  typeFile,
  waitOutMidnight,
} from "./ops-fixtures";
import { addPerson, freshEmail } from "./people-fixtures";

// The times on a file's Activity, in a live office, are the viewer's own clock. The audit trail
// keeps each moment in UTC; the screen must turn it into the viewer's wall clock before saying
// "Today 6:03 pm". Its own server and database. Everything is made up.

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

/** Minutes since midnight on the wall clock in `zone` right now. */
const minutesNow = (zone: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const at = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return at("hour") * 60 + at("minute");
};

/** "Today 6:03 pm" as minutes since midnight, or null when the stamp is not a time today. */
const stampMinutes = (text: string): number | null => {
  const match = /^Today (\d{1,2}):(\d{2}) (am|pm)/.exec(text);
  if (match === null) return null;
  const [, hour = "0", minute = "0", half = "am"] = match;
  return ((Number(hour) % 12) + (half === "pm" ? 12 : 0)) * 60 + Number(minute);
};

/** The smallest gap between two times of day, round the clock. */
const apart = (a: number, b: number): number => {
  const gap = Math.abs(a - b) % (24 * 60);
  return Math.min(gap, 24 * 60 - gap);
};

for (const zone of ["Asia/Kolkata", "America/Chicago", "Pacific/Auckland"]) {
  test(`${zone}: a file's Activity says today's time on the viewer's own clock`, async ({
    browser,
  }) => {
    // "Today" is read twice, when the change is made and when it is checked: not across midnight.
    await waitOutMidnight(zone);
    const context = await browser.newContext({ baseURL: stack.url, timezoneId: zone });
    const page = await context.newPage();
    await signInOn(page, stack, "manager");
    const id = await typeFile(page, stack, {
      address: `1 ${zone.split("/")[1]} Road, Testville`,
      buyer: "Mo Buyer",
      seller: "Ned Seller",
      closingDate: dayIn(zone, 30),
    });
    await startTypedFile(page, id);
    const first = page
      .getByRole("region", { name: /Activity/ })
      .getByRole("listitem")
      .first();
    const text = (await first.innerText()).replace(/\s+/g, " ").trim();
    // Just done, so it is "Today", at the time on the viewer's clock (not the server's UTC).
    const minutes = stampMinutes(text);
    expect(minutes, text).not.toBeNull();
    expect(
      apart(minutes ?? 0, minutesNow(zone)),
      `${text} vs the clock in ${zone}`,
    ).toBeLessThanOrEqual(3);
    await context.close();
  });
}

for (const zone of ["Asia/Kolkata", "Pacific/Auckland"]) {
  test(`${zone}: Settings says the day of a change to people on the viewer's own clock`, async ({
    browser,
  }, testInfo) => {
    // "Today" is read twice, when the change is made and when it is checked: not across midnight.
    await waitOutMidnight(zone);
    const context = await browser.newContext({ baseURL: stack.url, timezoneId: zone });
    const page = await context.newPage();
    await signInOn(page, stack, "manager", "/settings");
    const name = `Tz ${zone.split("/")[1]}`;
    await addPerson(page, {
      name,
      email: freshEmail("tz", testInfo.project.name),
      role: "Processor",
    });
    await page.reload();
    const latest = page
      .getByRole("region", { name: "Recent changes to people" })
      .getByRole("listitem")
      .first();
    // Just done, so it is today's date where the viewer is (not the server's UTC day).
    await expect(latest).toContainText(`${shortDate(dayIn(zone))}.`);
    await expect(latest).toContainText(name);
    await context.close();
  });
}
