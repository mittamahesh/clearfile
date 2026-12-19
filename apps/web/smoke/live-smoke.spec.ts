import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { formatTable, type Row, redact, summarise } from "./checks.ts";
import { readSmokeSettings } from "./guard.ts";
import { type FieldVerdict, judge, readField, waitForRead } from "./review.ts";
import { contractPdf, contractText, expectedFields, MARK, type Variant } from "./synthetic.ts";

// The live smoke test. It signs in to a real deployed site with the sign-in the owner typed into
// their own Terminal, and checks the main things work, including one real AI read of a pasted
// contract and one of an uploaded PDF. Run it with apps/web/scripts/smoke.sh. It is never run in CI.
//
// It only adds new, clearly marked files ("SMOKE TEST ..."), never changes or deletes anything that
// was there before, and does not start the files it makes. The sign-in is read from the environment,
// kept in memory, and removed from every line this prints.

const settings = readSmokeSettings(process.env);
const SECRETS = settings.ok ? [settings.settings.password, settings.settings.email] : [];
const PAGES = [
  { path: "/", name: "Today" },
  { path: "/files", name: "Files" },
  { path: "/inbox", name: "Inbox" },
  { path: "/money", name: "Money gate" },
  { path: "/reports", name: "Reports" },
  { path: "/settings", name: "Settings" },
  { path: "/files/new", name: "New file" },
];
const GREETINGS = /^(Good morning|Good afternoon|Good evening|Hello), /;

function greetingFor(zone: string | undefined, at: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hourCycle: "h23",
      ...(zone === undefined ? {} : { timeZone: zone }),
    }).format(at),
  );
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

/** Collects the step results and what was made, and prints both at the end. */
class Run {
  readonly rows: Row[] = [];
  readonly made: string[] = [];

  add(step: string, pass: boolean, reason: string): void {
    this.rows.push({ step, pass, reason: redact(summarise(reason), SECRETS) });
  }

  /** Runs one step. A throw is a FAIL with its first line as the reason; the run goes on. */
  async step(name: string, body: () => Promise<string>): Promise<boolean> {
    try {
      this.add(name, true, await body());
      return true;
    } catch (error) {
      this.add(name, false, error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  /** A step that cannot run because sign-in did not work. */
  blocked(name: string): false {
    this.add(name, false, "could not run: sign-in failed");
    return false;
  }
}

/** Errors the page reports while it is used: console errors, uncaught errors, server errors. */
function watchErrors(page: Page): string[] {
  const seen: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") seen.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => seen.push(`page error: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 500) seen.push(`server error ${response.status()}`);
  });
  return seen;
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function openNew(page: Page, tab?: string): Promise<void> {
  await page.goto("/files/new");
  await page.waitForLoadState("networkidle");
  if (tab !== undefined) await page.getByRole("tab", { name: tab }).click();
}

async function checkRead(run: Run, page: Page, variant: Variant, prefix: string): Promise<void> {
  const turnedAway = await waitForRead(page);
  const fileId = new URL(page.url()).searchParams.get("file");
  if (fileId !== null) run.made.push(`${prefix}: file ${fileId}`);
  if (turnedAway !== null) {
    for (const want of expectedFields(variant)) {
      run.add(`${prefix}: ${want.label}`, false, `the read was turned away: ${turnedAway}`);
    }
    return;
  }
  const source = contractText(variant);
  for (const want of expectedFields(variant)) {
    let verdict: FieldVerdict;
    try {
      verdict = judge(prefix, want, await readField(page, want.label), source);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      verdict = { step: `${prefix}: ${want.label}`, pass: false, reason };
    }
    run.add(verdict.step, verdict.pass, verdict.reason);
  }
}

async function freshContext(
  browser: Browser,
  baseURL: string,
  zone?: string,
): Promise<BrowserContext> {
  return browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 1000 },
    ...(zone === undefined ? {} : { timezoneId: zone }),
  });
}

test("live smoke test", async ({ browser }) => {
  if (!settings.ok) throw new Error(settings.message);
  const { baseUrl, email, password } = settings.settings;
  const run = new Run();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const typedAddress = `${MARK} typed file ${stamp}`;
  const ctx = await freshContext(browser, baseUrl);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  let typedId: string | null = null;

  // 1. Health: public, says live and database ok.
  await run.step("Health check", async () => {
    const anon = await freshContext(browser, baseUrl);
    try {
      const response = await anon.request.get("/api/health");
      expect(response.status()).toBe(200);
      const body = (await response.json()) as { status?: string; mode?: string; database?: string };
      expect(body, "health says live mode with the database ok").toEqual({
        status: "ok",
        mode: "live",
        database: "ok",
      });
      return "live mode, database ok";
    } finally {
      await anon.close();
    }
  });

  // 2. Sign in. Everything below needs it.
  const signedIn = await run.step("Sign in", async () => {
    await signIn(page, email, password);
    const refused = page.getByRole("alert").filter({ hasText: /\S/ }).first();
    const outcome = await Promise.race([
      page.waitForURL((url) => url.pathname !== "/login", { timeout: 30_000 }).then(() => "in"),
      refused.waitFor({ timeout: 30_000 }).then(() => "refused"),
    ]);
    if (outcome === "refused") {
      throw new Error(`the site did not sign this email in: ${await refused.innerText()}`);
    }
    return "signed in and left the sign-in page";
  });
  const needSignIn = async (name: string, body: () => Promise<string>): Promise<boolean> =>
    signedIn ? run.step(name, body) : run.blocked(name);

  // 3. The greeting follows the browser's clock and time zone.
  await needSignIn("Greeting matches this computer's clock", async () => {
    const before = greetingFor(undefined, new Date());
    await page.goto("/");
    const title = page.getByRole("heading", { level: 1 }).first();
    await expect(title).toHaveText(GREETINGS);
    await expect.poll(async () => (await title.innerText()).startsWith("Hello")).toBe(false);
    const shown = (await title.innerText()).split(",")[0] ?? "";
    expect([before, greetingFor(undefined, new Date())]).toContain(shown);
    return `"${shown}"`;
  });
  await needSignIn("Greeting follows another time zone", async () => {
    const zone = "Pacific/Auckland";
    const other = await freshContext(browser, baseUrl, zone);
    try {
      await other.addCookies(await ctx.cookies());
      const tab = await other.newPage();
      const before = greetingFor(zone, new Date());
      await tab.goto("/");
      const title = tab.getByRole("heading", { level: 1 });
      await expect(title).toHaveText(GREETINGS);
      // The cookie copied from the first browser makes the server say that browser's greeting for a
      // moment; the page then takes the emulated zone's hour. Wait for that, not the first paint.
      const shownNow = async () => ((await title.innerText()).split(",")[0] ?? "").trim();
      await expect
        .poll(async () => [before, greetingFor(zone, new Date())].includes(await shownNow()), {
          timeout: 15_000,
        })
        .toBe(true);
      const shown = await shownNow();
      return `"${shown}" for ${zone}`;
    } finally {
      await other.close();
    }
  });

  // 4. Sidebar and every main page, with no console errors.
  await needSignIn("Sidebar links", async () => {
    await page.goto("/");
    for (const { name } of PAGES.slice(0, 6)) {
      await expect(
        page.locator("aside").getByRole("link", { name: new RegExp(`^${name}`) }),
      ).toBeVisible();
    }
    return "Today, Files, Inbox, Money gate, Reports, Settings";
  });
  for (const { path, name } of PAGES) {
    await needSignIn(`Page ${name} (${path})`, async () => {
      errors.length = 0;
      const response = await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(response?.status(), "page status").toBe(200);
      expect(new URL(page.url()).pathname, "stays on the page").toBe(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      expect(errors, "console errors").toEqual([]);
      return "loads, no console errors";
    });
  }

  // 5. Type the details: the file is saved and is still there after a reload.
  await needSignIn("Type the details file persists", async () => {
    await openNew(page, "Type the details");
    await page.getByLabel("Property address (required)").fill(typedAddress);
    await page.getByLabel("Buyer").fill(`${MARK} Buyer`);
    await page.getByLabel("Seller").fill(`${MARK} Seller`);
    await page.getByLabel("Purchase price in whole dollars").fill("250000");
    await page.getByLabel("Closing date").fill("2027-05-20");
    await page.getByRole("button", { name: "Create the file" }).click();
    const title = page.getByRole("heading", { level: 1 }).first();
    await expect(title).toHaveText(typedAddress, { timeout: 30_000 });
    const here = new URL(page.url());
    typedId = here.searchParams.get("file") ?? here.pathname.split("/").pop() ?? null;
    await page.reload();
    await expect(title).toHaveText(typedAddress);
    await page.goto("/files");
    await expect(page.getByRole("link", { name: typedAddress }).first()).toBeVisible();
    run.made.push(`typed file "${typedAddress}"`);
    return "saved, still there after a reload and in Files";
  });

  // 6. Real AI: pasted text, then an uploaded PDF. One row per value.
  await needSignIn("AI read of pasted text starts", async () => {
    await openNew(page, "Paste text");
    await page.getByLabel("Contract text").fill(contractText("pasted"));
    await page.getByRole("button", { name: "Read it" }).click();
    return "sent to the real AI";
  }).then((started) => (started ? checkRead(run, page, "pasted", "Pasted text") : undefined));

  await needSignIn("AI read of a PDF starts", async () => {
    await openNew(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: `smoke-test-contract-${stamp}.pdf`,
      mimeType: "application/pdf",
      buffer: await contractPdf("pdf"),
    });
    return `uploaded smoke-test-contract-${stamp}.pdf`;
  }).then((started) => (started ? checkRead(run, page, "pdf", "PDF") : undefined));

  // 7. The client status link works without signing in and shows nothing internal.
  await needSignIn("Client status link opens without sign-in", async () => {
    if (typedId === null) throw new Error("no typed file to open a client link for");
    await page.goto(`/files/${typedId}`);
    const href = await page.getByRole("link", { name: "Client view" }).getAttribute("href");
    if (href === null) throw new Error("the file has no client link");
    const path = href.split("?")[0] ?? href;
    const anon = await freshContext(browser, baseUrl);
    try {
      const tab = await anon.newPage();
      const response = await tab.goto(path);
      expect(response?.status(), "status page status").toBe(200);
      expect(new URL(tab.url()).pathname, "not sent to sign-in").toBe(path);
      await expect(tab.getByRole("heading", { level: 1 }).first()).toHaveText(typedAddress);
      const text = await tab.locator("body").innerText();
      for (const internal of [
        "Sign out",
        "Money gate",
        "Settlement",
        "Needs a person",
        "Stage 1 of 8",
        "Back to the file",
      ]) {
        expect(text, `no "${internal}" on the client page`).not.toContain(internal);
      }
      expect(await tab.locator("aside").count(), "no staff sidebar").toBe(0);
      const forged = await tab.goto(`${path.slice(0, -1)}${path.endsWith("a") ? "b" : "a"}`);
      expect(forged?.status(), "a changed link").toBe(404);
      return "opens signed out, no staff pages or data, a changed link is refused";
    } finally {
      await anon.close();
    }
  });

  // 8. Sign out.
  await needSignIn("Sign out", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login", { timeout: 30_000 });
    await page.goto("/files");
    expect(new URL(page.url()).pathname, "signed out for good").toBe("/login");
    return "back at sign-in, private page now asks to sign in";
  });
  await ctx.close();

  // 9. A wrong password gets the friendly message.
  await run.step("Wrong password shows the friendly message", async () => {
    const anon = await freshContext(browser, baseUrl);
    try {
      const tab = await anon.newPage();
      await signIn(tab, email, `${MARK.toLowerCase().replace(" ", "-")}-wrong-password`);
      await expect(
        tab.getByRole("alert").filter({ hasText: "That email and password did not match." }),
      ).toBeVisible();
      expect(new URL(tab.url()).pathname).toBe("/login");
      return '"That email and password did not match."';
    } finally {
      await anon.close();
    }
  });

  // 10. A private route sends a stranger to sign-in.
  await run.step("Private page redirects to sign-in", async () => {
    const anon = await freshContext(browser, baseUrl);
    try {
      const tab = await anon.newPage();
      await tab.goto("/files");
      expect(new URL(tab.url()).pathname).toBe("/login");
      expect(new URL(tab.url()).searchParams.get("next")).toBe("/files");
      const bare = await anon.request.get("/files", { maxRedirects: 0 });
      expect(bare.status(), "a request that wants no page").toBe(401);
      expect(await bare.text()).not.toContain(MARK);
      return "page goes to /login, other requests get 401";
    } finally {
      await anon.close();
    }
  });

  console.log(`\nLive smoke test of ${baseUrl}\n\n${formatTable(run.rows)}`);
  console.log(
    run.made.length === 0
      ? "\nNo files were made."
      : `\nFiles this run made (all clearly marked "${MARK}"; ignore or delete them):\n${run.made.map((line) => `  - ${line}`).join("\n")}`,
  );
  const failed = run.rows.filter((row) => !row.pass).length;
  if (failed > 0) throw new Error(`${failed} smoke check(s) failed. See the table above.`);
});
