import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { type LiveStack, startLiveStack } from "./live-stack";
import {
  axeViolations,
  dayIn,
  horizontalOverflow,
  signInOn,
  startTypedFile,
  typeFile,
  viewerDay,
} from "./ops-fixtures";

// The client's status page in a live office: a public link that works only with the secret, shows
// only what a client may see, and never shows the demo. Its own server and database. Made up.

test.describe.configure({ mode: "serial" });

let stack: LiveStack;
let fileId = "";
let link = "";
test.beforeAll(async () => {
  stack = await startLiveStack();
});
test.afterAll(async () => {
  await stack.close();
});

const PRICE = "351234";
/** What the app's `makeStatusToken` makes: `file.expiry.signature`, signed with the link secret. */
const tokenFor = (id: string, expiry: string, secret: string): string => {
  const payload = `${id}.${expiry}`;
  const signature = createHmac("sha256", secret).update(payload).digest("base64url").slice(0, 24);
  return `${payload}.${signature}`;
};

test("the staff Client view button gives a link that opens without signing in", async ({
  page,
  browser,
}) => {
  await signInOn(page, stack, "closer");
  fileId = await typeFile(page, stack, {
    address: "3 Linkway, Testville",
    buyer: "Ida Buyer",
    seller: "Jon Seller",
    price: PRICE,
    closingDate: await viewerDay(page, 25),
  });
  await startTypedFile(page, fileId);
  const preview = await page.getByRole("link", { name: "Client view" }).getAttribute("href");
  expect(preview).toMatch(/^\/status\/file-new-[\w-]+\.\d{4}-\d{2}-\d{2}\.[\w-]{24}\?preview=1$/);
  link = (preview ?? "").replace("?preview=1", "");

  // A browser that has never signed in.
  const stranger = await (await browser.newContext()).newPage();
  const response = await stranger.goto(`${stack.url}${link}`);
  expect(response?.status()).toBe(200);
  expect(new URL(stranger.url()).pathname).toBe(link);
  await expect(
    stranger.getByRole("heading", { level: 1, name: "3 Linkway, Testville" }),
  ).toBeVisible();
  await expect(stranger.getByText("Your closing", { exact: true })).toBeVisible();
  await expect(stranger.getByText("Secure page for Ida Buyer")).toBeVisible();
  await expect(stranger.getByText("Your closer at Example Title Office")).toBeVisible();
  // The staff preview, when signed in, offers a way back to the file. The public link does not.
  await expect(stranger.getByRole("link", { name: "Back to the file" })).toHaveCount(0);
  await stranger.context().close();
  await page.goto(`${stack.url}${preview}`);
  await expect(page.getByRole("link", { name: "Back to the file" })).toBeVisible();
});

test("tells a client only what has happened: nothing is received or finished that was not", async ({
  browser,
}) => {
  // The file was typed in and started, so no contract and no title search is on it.
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(`${stack.url}${link}`);
  const steps = stranger.getByRole("list", { name: "Steps to your closing" });
  const items = steps.getByRole("listitem");
  await expect(items.nth(0)).toContainText("Waiting for your contract");
  await expect(items.nth(0)).toContainText("not done yet");
  await expect(items.nth(0)).toContainText("We have not received it yet");
  await expect(items.nth(1)).toContainText("Waiting on the title search");
  const text = await steps.innerText();
  expect(text).not.toMatch(/Contract received|Title search finished|Received [A-Z]|Finished [A-Z]/);
  expect(text).not.toMatch(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d/);
  await stranger.context().close();
});

test("shows a client nothing that is only for the office", async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: stack.url });
  const page = await request.get(link);
  const html = await page.text();
  // Inside the page text, not just what is visible: nothing hidden carries it either.
  const forbidden = [
    PRICE,
    "351,234",
    "@example.test",
    "Max Example",
    "Pat Example",
    "Jon Seller",
    "Asked a person to look",
    "audit",
    "queue:",
    "Money gate",
    "Settlement",
    "payoff",
    "Maple",
    "Birch",
    "Harbor",
  ];
  for (const word of forbidden) expect(html, word).not.toContain(word);
  expect(html).toContain("(512) 555-0100");
  await request.dispose();
});

test("is kept out of search engines and referrers, and gets the security headers", async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: stack.url });
  const response = await request.get(link);
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(headers["cache-control"]).toMatch(/no-store|no-cache|private/);
  // The proxy does not set its own referrer rule here: the page asks for none at all.
  expect(headers["referrer-policy"]).toBeUndefined();
  const html = await response.text();
  expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"\/?>/);
  expect(html).toMatch(/<meta name="referrer" content="no-referrer"\/?>/);
  // A link that does not work is just as quiet.
  const dead = await request.get("/status/not-a-real-token");
  expect(dead.status()).toBe(404);
  expect(await dead.text()).toMatch(/<meta name="robots" content="noindex, nofollow"\/?>/);
  await request.dispose();
});

test("refuses a tampered, forged, expired or unknown link, all in the same words", async ({
  playwright,
}) => {
  const request = await playwright.request.newContext({ baseURL: stack.url });
  const [id, expiry, signature] = link.replace("/status/", "").split(".") as [
    string,
    string,
    string,
  ];
  const otherFile = "file-new-00000000-0000-4000-8000-000000000000";
  const bad: Array<[string, string]> = [
    [
      "signature changed",
      `${id}.${expiry}.${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`,
    ],
    ["expiry moved on", `${id}.2099-12-31.${signature}`],
    ["another file's id", `${otherFile}.${expiry}.${signature}`],
    ["no signature", `${id}.${expiry}.`],
    ["too many parts", `${id}.${expiry}.${signature}.x`],
    ["signed with another secret", tokenFor(id, expiry, "some other secret")],
    ["a file that does not exist", tokenFor(otherFile, expiry, stack.linkSecret)],
    ["a demo file", tokenFor("file-123-maple", expiry, stack.linkSecret)],
    ["expired yesterday", tokenFor(id, dayIn("America/Chicago", -2), stack.linkSecret)],
    ["junk", "x"],
    ["encoded junk", encodeURIComponent("../../etc/passwd")],
  ];
  const words = new Set<string>();
  for (const [why, token] of bad) {
    const response = await request.get(`/status/${token}`);
    expect(response.status(), why).toBe(404);
    const html = await response.text();
    expect(html, why).not.toContain("3 Linkway");
    expect(html, why).not.toContain("Ida Buyer");
    // What a person reads: the page without its scripts (which carry the address that was asked for).
    words.add(
      html
        .replace(/<script[\s\S]*?<\/script>/g, "")
        .replace(/(?:href|src)="[^"]*"/g, "")
        .replace(/\s+/g, " "),
    );
  }
  // Nothing in the answer tells these apart (not a missing file from a bad signature).
  expect(words.size).toBe(1);
  // The control: the same kind of token, made the right way, is accepted.
  const good = tokenFor(id, expiry, stack.linkSecret);
  expect((await request.get(`/status/${good}`)).status()).toBe(200);
  await request.dispose();
});

test("has no accessibility violations and fits a phone, light and dark", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({
      colorScheme,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(`${stack.url}${link}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "3 Linkway, Testville" }),
    ).toBeVisible();
    expect(await axeViolations(page), colorScheme).toEqual([]);
    expect(await horizontalOverflow(page), colorScheme).toBeLessThanOrEqual(0);
    await page.goto(`${stack.url}/status/not-a-real-token`);
    expect(await axeViolations(page), `${colorScheme}, dead link`).toEqual([]);
    expect(await horizontalOverflow(page), `${colorScheme}, dead link`).toBeLessThanOrEqual(0);
    await context.close();
  }
});
