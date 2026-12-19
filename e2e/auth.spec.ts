import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { AUTH_PASSWORD, AUTH_URL, emailOf, fillLogin, signIn } from "./auth-fixtures";
import { clientLink } from "./helpers";

// A third copy of the app with sign-in on (port 3102, see playwright.config.ts). Everything here
// is made up: three people who share one throwaway password. Nothing leaves the machine.

test.use({ baseURL: AUTH_URL });

const SESSION = "clearfile-session";
const ACTING_AS = "clearfile-acting-as";
const WRONG = "That email and password did not match.";
const MAPLE = "/files/file-123-maple";

test.describe("the gate", () => {
  test("sends a visitor who is not signed in to /login, remembering the page", async ({ page }) => {
    await page.goto(MAPLE);
    await expect(page).toHaveURL(/\/login\?next=%2Ffiles%2Ffile-123-maple$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByText("123 Maple St")).toHaveCount(0);
    await fillLogin(page, emailOf("closer"), AUTH_PASSWORD);
    await expect(page).toHaveURL(/\/files\/file-123-maple$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
  });

  test("gives a plain 401 to an action post or an API call with no session", async ({
    request,
  }) => {
    const action = await request.post(MAPLE, {
      headers: { "next-action": "00", accept: "text/x-component" },
    });
    expect(action.status()).toBe(401);
    const api = await request.get("/files", { headers: { accept: "application/json" } });
    expect(api.status()).toBe(401);
    expect(await api.text()).not.toContain("Maple");
  });

  test("is not fooled by a path with a dot in it", async ({ request }) => {
    const response = await request.get("/files/file-123-maple.png", {
      maxRedirects: 0,
      headers: { accept: "text/html" },
    });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain("/login");
  });

  test("ignores a forged Act as cookie when nobody is signed in", async ({ page, context }) => {
    await context.addCookies([{ name: ACTING_AS, value: "manager", url: AUTH_URL }]);
    await page.goto("/money");
    await expect(page).toHaveURL(/\/login/);
  });

  test("keeps /api/health open to anyone", async ({ request }) => {
    expect((await request.get("/api/health")).status()).toBe(200);
  });

  test("shows the logo as the tab icon on the sign-in page, without a session", async ({
    page,
    request,
  }) => {
    await page.goto("/login");
    const href = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
    expect(href).toMatch(/^\/icon\.svg/);
    const icon = await request.get(href ?? "/icon.svg");
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toContain("image/svg+xml");
    expect((await request.get("/apple-icon.png")).status()).toBe(200);
    expect((await request.get("/favicon.ico")).status()).toBe(200);
  });
});

test.describe("signing in", () => {
  test("shows one generic message for a wrong password, and keeps the email", async ({ page }) => {
    await page.goto("/login");
    await fillLogin(page, emailOf("processor"), "not the password at all");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(WRONG);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel("Email")).toHaveValue(emailOf("processor"));
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    expect((await page.context().cookies()).some((c) => c.name === SESSION)).toBe(false);
  });

  test("says exactly the same for an email that does not exist", async ({ page }) => {
    await page.goto("/login");
    await fillLogin(page, "nobody@example.test", AUTH_PASSWORD);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(WRONG);
  });

  test("lands on Today with the person's name and role", async ({ page }) => {
    await signIn(page, "processor");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Pat");
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Signed in as Pat Example" })).toBeVisible();
    const panel = page.getByRole("region", { name: "Your sign-in" });
    await expect(panel).toContainText("Pat Example");
    await expect(panel).toContainText("Processor");
    await expect(page.getByRole("button", { name: "Closer", exact: true })).toHaveCount(0);
    await expect(page.getByText("Act as", { exact: true })).toHaveCount(0);
  });

  test("writes the signed-in name once in the sidebar, not twice", async ({ page }) => {
    await signIn(page, "processor");
    // The sidebar is in the page on every screen size (hidden below the md breakpoint).
    const sidebar = page.locator("aside");
    await expect(sidebar.getByText("Pat Example")).toHaveCount(1);
    await expect(sidebar.getByText("Signed in as")).toHaveCount(0);
    await expect(sidebar.getByText("Sign out", { exact: true })).toHaveCount(1);
  });

  test("sets a HttpOnly, SameSite=Lax session cookie, Secure because the server runs in production", async ({
    page,
  }) => {
    await signIn(page, "closer");
    const cookie = (await page.context().cookies()).find((c) => c.name === SESSION);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/", secure: true });
    expect(cookie?.value.split(".")).toHaveLength(2);
  });

  test("never sends a person to another site after signing in", async ({ page }) => {
    for (const next of ["https://evil.example/", "//evil.example", "/\\evil.example"]) {
      await page.goto(`/login?next=${encodeURIComponent(next)}`);
      await fillLogin(page, emailOf("closer"), AUTH_PASSWORD);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(new URL(page.url()).origin).toBe(AUTH_URL);
      await page.context().clearCookies();
    }
  });

  test("blocks an email after five wrong tries, even one that does not exist", async ({ page }) => {
    const email = `locked-${Date.now()}@example.test`;
    await page.goto("/login");
    for (let i = 0; i < 5; i += 1) {
      // Wait for each try to finish, or the form is reset under the next one.
      const answered = page.waitForResponse((reply) => reply.request().method() === "POST");
      await fillLogin(page, email, `wrong password ${i}`);
      await answered;
      await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
      await expect(page.getByRole("main").getByRole("alert")).toHaveText(WRONG);
    }
    await fillLogin(page, email, "wrong password again");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Too many attempts. Try again in a few minutes.",
    );
  });

  test("the sign-in page sends no caches, and cannot be framed", async ({ request }) => {
    const response = await request.get("/login");
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  });
});

test.describe("the sign-in page layout", () => {
  const PROMISES = [
    "Every value comes with its quote and page.",
    "A person approves every wire.",
    "Unknown is never shown as zero.",
  ];

  test.describe("on a wide screen", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("shows the brand panel with its headline and three promises beside the form", async ({
      page,
    }) => {
      await page.goto("/login");
      const main = page.getByRole("main");
      await expect(main.getByText("Every file, cleared.")).toBeVisible();
      for (const promise of PROMISES) await expect(main.getByText(promise)).toBeVisible();
      await expect(main.getByRole("listitem")).toHaveCount(PROMISES.length);
      const form = await page.getByRole("button", { name: "Sign in" }).boundingBox();
      const headline = await main.getByText("Every file, cleared.").boundingBox();
      expect(headline?.x).toBeLessThan(form?.x ?? 0);
      expect(headline?.y).toBeLessThan(900);
      await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        900,
      );
    });
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("has no sideways scroll, shows the name and headline, and keeps the form in view", async ({
      page,
    }) => {
      await page.goto("/login");
      const width = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        window: window.innerWidth,
      }));
      expect(width.page).toBeLessThanOrEqual(width.window);
      const main = page.getByRole("main");
      await expect(main.getByText("Clearfile", { exact: true })).toBeVisible();
      await expect(main.getByText("Every file, cleared.")).toBeVisible();
      for (const promise of PROMISES) await expect(main.getByText(promise)).toBeHidden();
      await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign in" })).toBeInViewport();
    });

    test("gives the Show button a touch target of at least 44 pixels", async ({ page }) => {
      await page.goto("/login");
      const box = await page.getByRole("button", { name: "Show password" }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    });
  });
});

test.describe("the Show / Hide password button", () => {
  test("switches the field between hidden and shown, and the page text never holds the password", async ({
    page,
  }) => {
    await page.goto("/login");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill(AUTH_PASSWORD);
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveAttribute("autocomplete", "current-password");

    const show = page.getByRole("button", { name: "Show password" });
    await expect(show).toHaveAttribute("aria-controls", (await field.getAttribute("id")) ?? "");
    await expect(show).not.toHaveAttribute("aria-pressed", /.*/);
    await show.click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(AUTH_PASSWORD);
    await expect(page.getByRole("button", { name: "Show password" })).toHaveCount(0);
    const hide = page.getByRole("button", { name: "Hide password" });
    await expect(hide).toBeFocused();
    expect(await page.locator("body").innerText()).not.toContain(AUTH_PASSWORD);
    expect(await page.content()).not.toContain(AUTH_PASSWORD);

    await hide.click();
    await expect(field).toHaveAttribute("type", "password");
    await expect(page.getByRole("button", { name: "Show password" })).toBeVisible();
  });

  test("works from the keyboard and still signs in", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(emailOf("closer"));
    await page.getByLabel("Password", { exact: true }).fill(AUTH_PASSWORD);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Show password" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Cleo");
  });
});

test.describe("what a signed-in person can do", () => {
  test("a processor is still refused a closer-only action by the real rule", async ({ page }) => {
    await signIn(page, "processor", MAPLE);
    await page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /cannot check the audit trail/ }),
    ).toBeVisible();
  });

  test("a closer can do it", async ({ page }) => {
    await signIn(page, "closer", MAPLE);
    await page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(page.getByText(/The audit chain is intact/)).toBeVisible();
  });

  test("a forged Act as cookie has no effect on a signed-in processor", async ({
    page,
    context,
  }) => {
    await signIn(page, "processor", MAPLE);
    await context.addCookies([{ name: ACTING_AS, value: "manager", url: AUTH_URL }]);
    await page.reload();
    await page.getByRole("button", { name: "Verify audit chain" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /cannot check the audit trail/ }),
    ).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Signed in as Pat Example" })).toBeVisible();
  });

  test("a person who changes the cookie of the session to claim a role is signed out", async ({
    page,
    context,
  }) => {
    await signIn(page, "processor");
    const forged = Buffer.from(
      JSON.stringify({
        email: emailOf("processor"),
        role: "manager",
        name: "Pat Example",
        issuedAt: Date.now(),
        expiresAt: Date.now() + 3_600_000,
      }),
    ).toString("base64url");
    await context.addCookies([{ name: SESSION, value: `${forged}.AAAA`, url: AUTH_URL }]);
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login/);
  });

  test("the money screen has no switcher, and shows the signed-in role's abilities", async ({
    page,
  }) => {
    await signIn(page, "processor", "/money");
    await expect(page.getByRole("heading", { name: /Acting as/ })).toHaveCount(0);
    await expect(page.getByRole("form", { name: "Choose who you are acting as" })).toHaveCount(0);
  });
});

test.describe("the client status link", () => {
  test("opens with no session at all", async ({ page, browser }) => {
    await signIn(page, "closer");
    const link = await clientLink(page, "file-123-maple");
    const stranger = await browser.newContext({ baseURL: AUTH_URL });
    const visitor = await stranger.newPage();
    await visitor.goto(link);
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await expect(visitor).toHaveURL(/\/status\//);
    await stranger.close();
  });
});

test.describe("signing out", () => {
  test("returns to /login, and Back does not show the page again", async ({ page }) => {
    await signIn(page, "closer");
    await page.goto(MAPLE);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("123 Maple St");
    await page.goto("/settings");
    await page
      .getByRole("region", { name: "Your sign-in" })
      .getByRole("button", { name: "Sign out" })
      .click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.context().cookies()).some((c) => c.name === SESSION)).toBe(false);
    await page.goBack();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("123 Maple St")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await page.goto(MAPLE);
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("the sign-in artwork", () => {
  test("is decoration only: hidden from screen readers, never focused, and clicks pass through", async ({
    page,
  }) => {
    await page.goto("/login");
    const art = page.locator("main svg.login-art");
    expect(await art.count()).toBeGreaterThan(0);
    for (const svg of await art.all()) {
      await expect(svg).toHaveAttribute("aria-hidden", "true");
      await expect(svg).toHaveCSS("pointer-events", "none");
    }
    // The art adds nothing to the tab order: Tab goes from the email field to the password field,
    // then the Show button, then Sign in, and nothing inside an svg is ever focused.
    await page.getByLabel("Email").focus();
    for (let stop = 0; stop < 3; stop += 1) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("svg") ?? null)).toBeNull();
    }
    await expect(page.getByRole("button", { name: "Sign in" })).toBeFocused();
    // The accessibility tree shows the words and the form, and none of the drawing.
    await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show password" })).toBeVisible();
  });

  test("fills the page on a wide screen and shrinks away on a phone, with no sideways scrolling", async ({
    page,
  }, testInfo) => {
    await page.goto("/login");
    const wide = testInfo.project.name === "desktop";
    const visible = await page
      .locator("main svg.login-art")
      .evaluateAll((all) => all.filter((svg) => getComputedStyle(svg).display !== "none").length);
    expect(visible).toBe(wide ? 5 : 0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    // The words are still there on both.
    await expect(page.getByText("Every file, cleared.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  test("is turned down in the dark theme and full strength in the light one", async ({ page }) => {
    const opacityOfArt = () =>
      page
        .locator("main svg.login-art")
        .first()
        .evaluate((svg) => getComputedStyle(svg).opacity);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/login");
    expect(await opacityOfArt()).toBe("1");
    await page.emulateMedia({ colorScheme: "dark" });
    expect(Number(await opacityOfArt())).toBeLessThan(1);
  });

  test("keeps Show and Hide working over the artwork", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password", { exact: true });
    await password.fill("a made-up secret");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });
});

test.describe("accessibility", () => {
  const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

  test("the sign-in page has no automatically detectable violations", async ({ page }) => {
    await page.goto("/login");
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
  });

  test("the sign-in page has none in the dark theme either", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
  });

  test("the sign-in page with an error has none either", async ({ page }) => {
    await page.goto("/login");
    await fillLogin(page, emailOf("processor"), "not the password at all");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(WRONG);
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
  });

  test("the form works from the keyboard alone", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").focus();
    await page.keyboard.type(emailOf("closer"));
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    await page.keyboard.type(AUTH_PASSWORD);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Good morning, Cleo");
  });

  test("the signed-in settings page has no violations", async ({ page }) => {
    await signIn(page, "manager", "/settings");
    // The title streams in after the page body. Audit the finished page, not a half-loaded one.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
    await expect(page).toHaveTitle(/Settings/);
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`),
    ).toEqual([]);
  });
});
