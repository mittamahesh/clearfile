import { expect, type Page, test } from "@playwright/test";
import { signSession } from "../apps/web/src/lib/auth/session.ts";
import { emailOf } from "./auth-fixtures";
import { type LiveStack, startLiveStack } from "./live-stack";
import { dayIn, signInOn, startTypedFile, typeFile, waitOutMidnight } from "./ops-fixtures";

// Time in a live office follows the viewer's own clock: the time zone cookie, the greeting and
// "due today". Its own server and database. Everything is made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

const TZ = "clearfile-tz";
const KOLKATA = "Asia/Kolkata";
/** Some browsers name Kolkata by its older name. Both are the same zone. */
const NAMES: Record<string, string[]> = {
  "Asia/Kolkata": ["Asia/Kolkata", "Asia/Calcutta"],
  "America/Chicago": ["America/Chicago"],
};
const CHICAGO = "America/Chicago";
/** Always at least a day apart, whatever the real time is. */
const EARLIEST = "Pacific/Kiritimati";
const LATEST = "Pacific/Pago_Pago";

const hourIn = (zone: string, at = new Date()): number =>
  Number(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hourCycle: "h23" }).format(
      at,
    ),
  );
const greetingFor = (hour: number): string =>
  hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

/** The greetings that are right for a zone from a moment ago to a moment from now. */
const rightGreetings = (zone: string): string[] => {
  const around = [-90_000, 0, 90_000].map((ms) => new Date(Date.now() + ms));
  return [...new Set(around.map((at) => greetingFor(hourIn(zone, at))))];
};

/** A signed session cookie for the manager, so a plain request can ask for a page as them. */
const sessionCookie = (): string => {
  const now = Date.now();
  const value = signSession(
    {
      email: emailOf("manager"),
      role: "manager",
      name: "Max Example",
      issuedAt: now - 1000,
      expiresAt: now + 3_600_000,
    },
    stack.sessionSecret,
  );
  return `clearfile-session=${value}`;
};

const todayHeading = async (page: Page): Promise<string> =>
  (await page.getByRole("heading", { level: 1 }).innerText()).trim();

test.describe("the viewer's time zone", () => {
  for (const zone of [KOLKATA, CHICAGO]) {
    test(`${zone}: the browser tells the server, and the greeting follows that clock`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ baseURL: stack.url, timezoneId: zone });
      const page = await context.newPage();
      await signInOn(page, stack, "manager");
      await expect
        .poll(async () => (await context.cookies()).find((c) => c.name === TZ)?.value)
        .toMatch(new RegExp(`^(${(NAMES[zone] ?? []).map(encodeURIComponent).join("|")})$`));
      const cookie = (await context.cookies()).find((c) => c.name === TZ);
      expect(cookie).toMatchObject({ httpOnly: false, sameSite: "Lax", path: "/" });
      // Not a session cookie: it lasts about a year.
      expect((cookie?.expires ?? 0) * 1000 - Date.now()).toBeGreaterThan(300 * 86_400_000);
      await expect
        .poll(async () =>
          rightGreetings(zone)
            .map((g) => `${g}, Max`)
            .includes(await todayHeading(page)),
        )
        .toBe(true);
      await context.close();
    });
  }

  test("the greeting is read from the browser's own clock, in each zone", async ({ browser }) => {
    // A fixed browser moment: 03:00 UTC is 08:30 in Kolkata and 21:00 the evening before in Chicago.
    const at = new Date("2027-03-10T03:00:00Z");
    for (const [zone, greeting] of [
      [KOLKATA, "Good morning, Max"],
      [CHICAGO, "Good evening, Max"],
    ] as const) {
      const context = await browser.newContext({ baseURL: stack.url, timezoneId: zone });
      const page = await context.newPage();
      await page.clock.setFixedTime(at);
      await signInOn(page, stack, "manager");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(greeting);
      await context.close();
    }
    const noon = new Date("2027-03-10T12:30:00Z");
    for (const [zone, greeting] of [
      [KOLKATA, "Good evening, Max"], // 18:00
      [CHICAGO, "Good morning, Max"], // 06:30
    ] as const) {
      const context = await browser.newContext({ baseURL: stack.url, timezoneId: zone });
      const page = await context.newPage();
      await page.clock.setFixedTime(noon);
      await signInOn(page, stack, "manager");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(greeting);
      await context.close();
    }
  });

  test("a first visit with no cookie gets a neutral hello, never a wrong good morning", async ({
    playwright,
  }) => {
    const request = await playwright.request.newContext({
      baseURL: stack.url,
      extraHTTPHeaders: { accept: "text/html" },
    });
    const first = await (await request.get("/", { headers: { cookie: sessionCookie() } })).text();
    expect(first).toContain("Hello, Max");
    expect(first).not.toMatch(/Good (morning|afternoon|evening), Max/);
    // Once the server knows the zone it says the right thing straight away.
    const known = await (
      await request.get("/", {
        headers: { cookie: `${sessionCookie()}; ${TZ}=${encodeURIComponent(KOLKATA)}` },
      })
    ).text();
    const said = /(Good (?:morning|afternoon|evening)), Max/.exec(known)?.[1] ?? "";
    expect(rightGreetings(KOLKATA)).toContain(said);
    // A zone that is not real, or too long, is ignored and the server stays neutral.
    for (const junk of ["Mars/Olympus", "x".repeat(200), "%E0%A4%A", "<script>"]) {
      const answer = await (
        await request.get("/", { headers: { cookie: `${sessionCookie()}; ${TZ}=${junk}` } })
      ).text();
      expect(answer, junk).toContain("Hello, Max");
    }
    await request.dispose();
  });

  test("in the browser the neutral hello is corrected, and the zone cookie is set once", async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: stack.url, timezoneId: KOLKATA });
    const page = await context.newPage();
    await signInOn(page, stack, "manager");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /^Good (morning|afternoon|evening), Max$/,
    );
    expect((await context.cookies()).some((c) => c.name === TZ)).toBe(true);
    // With the cookie in place the next visit is right on the first paint: no neutral hello first.
    const cookie = (await context.cookies()).find((c) => c.name === TZ)?.value ?? "";
    const next = await context.request.get(`${stack.url}/`, { headers: { accept: "text/html" } });
    expect(next.headers()["set-cookie"] ?? "").not.toContain(TZ);
    expect(await next.text()).toMatch(/Good (morning|afternoon|evening), Max/);
    expect((await context.cookies()).find((c) => c.name === TZ)?.value).toBe(cookie);
    await context.close();
  });

  test("'due today' is the viewer's today, not the server's or another zone's", async ({
    browser,
  }) => {
    // The file's dates are made from today in Kiritimati and read back from it a moment later: not
    // across that zone's midnight, or the "today" that made them is not the "today" that reads them.
    await waitOutMidnight(EARLIEST);
    const manager = await browser.newContext({ baseURL: stack.url, timezoneId: EARLIEST });
    const page = await manager.newPage();
    await signInOn(page, stack, "manager");
    // Closing two days after the day it is on Kiritimati: the attendee list is due that very day.
    const target = dayIn(EARLIEST, 0);
    const id = await typeFile(page, stack, {
      address: "4 Dateline Drive, Testville",
      buyer: "Kay Buyer",
      seller: "Lou Seller",
      closingDate: dayIn(EARLIEST, 2),
    });
    await startTypedFile(page, id);
    const dueToday = async (p: Page): Promise<string> => {
      await p.goto(`${stack.url}/reports`);
      await expect(p.getByText("Queue by age")).toBeVisible();
      return (await p.getByText("Due today", { exact: true }).locator("..").innerText()).replace(
        /\s+/g,
        " ",
      );
    };
    expect(await dueToday(page)).toMatch(/Due today 1$/);
    await manager.close();

    const behind = await browser.newContext({ baseURL: stack.url, timezoneId: LATEST });
    const there = await behind.newPage();
    await signInOn(there, stack, "manager");
    expect(dayIn(LATEST, 0) < target).toBe(true);
    expect(await dueToday(there)).toMatch(/Due today 0$/);
    await behind.close();
  });
});
