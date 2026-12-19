import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { signSession } from "../apps/web/src/lib/auth/session.ts";
import { AUTH_PASSWORD, emailOf, fillLogin } from "./auth-fixtures";
import { type LiveStack, startLiveStack } from "./live-stack";
import { signInOn, typeFile } from "./ops-fixtures";

// Who can get in to a live workspace, and what happens when they cannot. Its own server and
// throwaway database. Everything is made up.

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "../apps/web");
const WRONG = "That email and password did not match.";
const TOO_MANY = "Too many attempts. Try again in a few minutes.";
const SESSION = "clearfile-session";

let stack: LiveStack;
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

/** Every page and route handler in the app, as a URL path with a made-up value for each [param]. */
function appRoutes(): string[] {
  const root = join(WEB, "src/app");
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/^(page|route)\.tsx?$/.test(name)) found.push(dir.slice(root.length));
    }
  };
  walk(root);
  return found
    .map((dir) =>
      dir
        .split("/")
        .filter((part) => part !== "" && !/^\(.*\)$/.test(part))
        .map((part) => part.replace(/^\[(.+)\]$/, "made-up-$1"))
        .join("/"),
    )
    .map((path) => `/${path}`);
}

/** The only paths a stranger may open: the sign-in page, the health check and a client's link. */
const OPEN = (path: string) =>
  path === "/login" || path === "/api/health" || path.startsWith("/status/");

test.describe("signing in and out", () => {
  test("a wrong password and an unknown email get the same plain words", async ({ page }) => {
    await page.goto(`${stack.url}/login`);
    await fillLogin(page, emailOf("closer"), "not the password");
    await expect(page.getByText(WRONG)).toBeVisible();
    await fillLogin(page, "nobody@example.test", "not the password");
    await expect(page.getByText(WRONG)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("signs in to Today, keeps the session across a reload, and signs out for good", async ({
    page,
    context,
  }) => {
    await signInOn(page, stack, "closer");
    await expect(page).toHaveURL(`${stack.url}/`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cleo");
    const cookie = (await context.cookies()).find((c) => c.name === SESSION);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/", secure: true });
    // The cookie is a session that lasts hours, not a persistent login for ever.
    expect((cookie?.expires ?? 0) * 1000 - Date.now()).toBeLessThanOrEqual(12 * 3_600_000);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cleo");

    await page.goto(`${stack.url}/settings`);
    await page
      .getByRole("region", { name: "Your sign-in" })
      .getByRole("button", { name: "Sign out" })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await context.cookies()).find((c) => c.name === SESSION)?.value ?? "").toBe("");
    // Going back to a private page does not show it again.
    await page.goto(`${stack.url}/files`);
    await expect(page).toHaveURL(/\/login\?next=%2Ffiles$/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Files");
  });

  test("sends a signed-out visitor to sign in and then on to the page they asked for", async ({
    page,
  }) => {
    await page.goto(`${stack.url}/reports`);
    await expect(page).toHaveURL(/\/login\?next=%2Freports$/);
    await fillLogin(page, emailOf("processor"), AUTH_PASSWORD);
    await expect(page).toHaveURL(`${stack.url}/reports`);
    // A `next` that points off the site is ignored.
    await page.context().clearCookies();
    await page.goto(`${stack.url}/login?next=${encodeURIComponent("https://example.test/steal")}`);
    await fillLogin(page, emailOf("processor"), AUTH_PASSWORD);
    await expect(page).toHaveURL(`${stack.url}/`);
  });
});

test.describe("sessions that should not work", () => {
  const person = () => ({
    email: emailOf("manager"),
    role: "manager" as const,
    name: "Max Example",
  });
  const cookieFor = (issuedAt: number, expiresAt: number, secret = stack.sessionSecret) =>
    signSession({ ...person(), issuedAt, expiresAt }, secret);

  test("accepts a cookie made the right way, and refuses each way a session can be wrong", async ({
    page,
    context,
  }) => {
    const now = Date.now();
    const HOUR = 3_600_000;
    const tryCookie = async (value: string): Promise<boolean> => {
      await context.clearCookies();
      await context.addCookies([{ name: SESSION, value, url: stack.url }]);
      // Asked without following redirects, so what the gate said is what is measured (a browser
      // navigation can be aborted by the redirect it is given).
      const answer = await context.request.get(`${stack.url}/settings`, {
        maxRedirects: 0,
        headers: { accept: "text/html,application/xhtml+xml" },
      });
      if (answer.status() === 200) return true;
      expect(answer.status()).toBe(307);
      expect(answer.headers().location).toContain("/login");
      return false;
    };
    // The control: if this one is refused, the others prove nothing.
    expect(await tryCookie(cookieFor(now - 1000, now + HOUR))).toBe(true);
    // And a browser really does get the page with it.
    await page.goto(`${stack.url}/settings`);
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    // Idle too long (expired a second ago).
    expect(await tryCookie(cookieFor(now - HOUR, now - 1000))).toBe(false);
    // Older than the longest a session may last (12 hours), even though it says it is still live.
    expect(await tryCookie(cookieFor(now - 13 * HOUR, now + HOUR))).toBe(false);
    // Claims to have started in the future.
    expect(await tryCookie(cookieFor(now + HOUR, now + 2 * HOUR))).toBe(false);
    // Signed with some other secret.
    expect(await tryCookie(cookieFor(now - 1000, now + HOUR, "another secret".repeat(4)))).toBe(
      false,
    );
    // The right cookie with its signature changed by one character.
    const good = cookieFor(now - 1000, now + HOUR);
    expect(await tryCookie(`${good.slice(0, -2)}${good.endsWith("AA") ? "BB" : "AA"}`)).toBe(false);
    // A person who is not on the list, signed correctly.
    const stranger = signSession(
      {
        email: "nobody@example.test",
        role: "manager",
        name: "Nobody",
        issuedAt: now - 1000,
        expiresAt: now + HOUR,
      },
      stack.sessionSecret,
    );
    expect(await tryCookie(stranger)).toBe(false);
    // Junk.
    for (const junk of ["", "a.b", "...", "not-a-session"])
      expect(await tryCookie(junk)).toBe(false);
  });

  test("blocks an email after repeated wrong passwords, even for the right password", async ({
    browser,
  }) => {
    // Its own server: the count is kept in the server's memory and must not touch other tests.
    const own = await startLiveStack();
    try {
      const page = await (await browser.newContext()).newPage();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await page.goto(`${own.url}/login`);
        await fillLogin(page, emailOf("closer"), `wrong ${attempt}`);
        await expect(page.getByText(WRONG)).toBeVisible();
      }
      await page.goto(`${own.url}/login`);
      await fillLogin(page, emailOf("closer"), AUTH_PASSWORD);
      await expect(page.getByText(TOO_MANY)).toBeVisible();
      await expect(page).toHaveURL(/\/login/);
      // Someone who is not on the list is counted and blocked the same way: nothing is given away.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await page.goto(`${own.url}/login`);
        await fillLogin(page, "ghost@example.test", "wrong");
        await expect(page.getByText(WRONG)).toBeVisible();
      }
      await page.goto(`${own.url}/login`);
      await fillLogin(page, "ghost@example.test", "wrong");
      await expect(page.getByText(TOO_MANY)).toBeVisible();
      // Another person is not affected.
      await page.goto(`${own.url}/login`);
      await fillLogin(page, emailOf("manager"), AUTH_PASSWORD);
      await expect(page).not.toHaveURL(/\/login/);
      await page.context().close();
    } finally {
      await own.close();
    }
  });
});

test.describe("a stranger", () => {
  test("is turned away from every page and route in the app", async ({ playwright }) => {
    const routes = appRoutes();
    // The list is read from the source, so a new page is covered the day it is added.
    expect(routes).toEqual(
      expect.arrayContaining([
        "/",
        "/files",
        "/inbox",
        "/reports",
        "/settings",
        "/money",
        "/login",
      ]),
    );
    const request = await playwright.request.newContext({ baseURL: stack.url, maxRedirects: 0 });
    for (const path of routes) {
      const asPage = await request.get(path, { headers: { accept: "text/html" } });
      const asData = await request.get(path, { headers: { accept: "application/json" } });
      const asFlight = await request.get(path, { headers: { rsc: "1" } });
      if (OPEN(path)) {
        expect(asPage.status(), path).not.toBe(307);
        expect(asData.status(), path).not.toBe(401);
        continue;
      }
      expect(asPage.status(), path).toBe(307);
      expect(asPage.headers().location ?? "", path).toMatch(/\/login(\?next=.*)?$/);
      expect(asData.status(), path).toBe(401);
      // The framework's background page fetch is turned away as well (a redirect or a plain 401).
      expect([307, 401], path).toContain(asFlight.status());
      for (const response of [asPage, asData, asFlight]) {
        const body = await response.text();
        expect(body, path).not.toMatch(/Example Title Office|Max Example|Pat Example/);
        expect(response.headers()["cache-control"], path).toBe("no-store");
      }
    }
    // A path with a dot or extra segments is still a page: it is gated too.
    for (const path of ["/files/x.png", "/files/a/b/c", "/api/anything", "/nope"]) {
      const response = await request.get(path, { headers: { accept: "text/html" } });
      expect(response.status(), path).toBe(307);
    }
    await request.dispose();
  });

  test("cannot run any server action", async ({ playwright }) => {
    const manifest = JSON.parse(
      readFileSync(join(WEB, ".next/server/server-reference-manifest.json"), "utf8"),
    ) as { node: Record<string, unknown> };
    const ids = Object.keys(manifest.node);
    // Sign in, people, money, intake, files: the build lists every one of them.
    expect(ids.length).toBeGreaterThanOrEqual(25);
    const request = await playwright.request.newContext({ baseURL: stack.url, maxRedirects: 0 });
    for (const id of ids) {
      for (const path of ["/", "/settings", "/files/new", "/money"]) {
        const response = await request.post(path, {
          headers: { "next-action": id, accept: "text/x-component", "content-type": "text/plain" },
          data: "[]",
        });
        expect(response.status(), `${id} at ${path}`).toBe(401);
        expect(await response.text()).toBe("Sign in to continue.");
      }
    }
    await request.dispose();
  });

  test("cannot read a file, its client page or the health check for any private detail", async ({
    page,
    playwright,
  }) => {
    await signInOn(page, stack, "manager");
    const fileId = await typeFile(page, stack, { address: "5 Hidden Row, Testville" });
    const request = await playwright.request.newContext({ baseURL: stack.url, maxRedirects: 0 });
    expect(
      (await request.get(`/files/${fileId}`, { headers: { accept: "text/html" } })).status(),
    ).toBe(307);
    expect(
      (
        await request.get(`/files/${fileId}/settlement`, { headers: { accept: "text/html" } })
      ).status(),
    ).toBe(307);
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    const text = await health.text();
    expect(text).toBe('{"status":"ok","mode":"live","database":"ok"}');
    expect(text).not.toContain("postgres");
    await request.dispose();
  });
});
