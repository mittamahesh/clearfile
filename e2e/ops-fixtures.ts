import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { AUTH_PASSWORD, type AuthPerson, emailOf, fillLogin } from "./auth-fixtures";
import type { LiveStack } from "./live-stack";

/** Shared steps for the live-workspace checks around a file (e2e/live-ops-*.spec.ts). All made up. */

export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Signs in as one of the three made-up people on this stack and waits for the page after. */
export async function signInOn(
  page: Page,
  stack: LiveStack,
  role: AuthPerson,
  next = "/",
): Promise<void> {
  await page.goto(`${stack.url}/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, emailOf(role), AUTH_PASSWORD);
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export type NewDeal = {
  address: string;
  buyer?: string;
  seller?: string;
  price?: string;
  closingDate?: string;
};

/** Opens a file with "Type the details" (no AI) and returns its id. */
export async function typeFile(page: Page, stack: LiveStack, deal: NewDeal): Promise<string> {
  await page.goto(`${stack.url}/files/new`);
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(deal.address);
  await page.getByLabel("Buyer").fill(deal.buyer ?? "");
  await page.getByLabel("Seller").fill(deal.seller ?? "");
  await page.getByLabel("Purchase price in whole dollars").fill(deal.price ?? "");
  await page.getByLabel("Closing date").fill(deal.closingDate ?? "");
  await page.getByRole("button", { name: "Create the file" }).click();
  await expect(page).toHaveURL(/\/files\/new\?file=file-new-/);
  return new URL(page.url()).searchParams.get("file") ?? "";
}

/** Starts a typed file (builds its checklist) and waits for the file page. */
export async function startTypedFile(page: Page, fileId: string): Promise<void> {
  await page.getByRole("button", { name: "Start the file" }).click();
  await expect(page).toHaveURL(new RegExp(`/files/${fileId}$`));
  await expect(page.getByRole("heading", { level: 2, name: "Requirements" })).toBeVisible();
}

/** The day `days` from the calendar day it is in `zone`, as YYYY-MM-DD. */
export function dayIn(zone: string, days = 0, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  const [y = 1970, m = 1, d = 1] = parts.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The zone the app reads "today" in for this browser. A live office follows the viewer's own
 * clock (their zone cookie, which the browser sets from this very zone), so a date a test types in
 * must count from the same zone. A fixed zone such as America/Chicago is wrong whenever the
 * browser is somewhere else (CI is UTC): from evening to midnight Chicago time it is already
 * tomorrow for the app.
 */
export const viewerZone = (page: Page): Promise<string> =>
  page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);

/** The day `days` from today as this browser's viewer sees it, as YYYY-MM-DD. */
export async function viewerDay(page: Page, days = 0): Promise<string> {
  return dayIn(await viewerZone(page), days);
}

/**
 * Closing this many days from today for a file that has one late document (the contract, due 30
 * days before closing) and one that is due tomorrow (the title commitment, 21 days before). Chasing
 * writes a second request for a document 4 to 10 days late, and an escalation to the manager (who
 * has no saved contact here) from 11, so 8 days late stays a second request whether the app's
 * today is a day earlier or later than the test's, at any hour of the day.
 */
export const CLOSING_WITH_ONE_LATE_DOCUMENT = 22;

/**
 * Waits out the last seconds before midnight in `zone`, so a test that reads the calendar day twice
 * (once to make a date, once to compare) cannot see two different days.
 */
export async function waitOutMidnight(zone: string, margin = 45_000): Promise<void> {
  for (;;) {
    const now = new Date();
    const [h = 0, m = 0, s = 0] = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .format(now)
      .split(":")
      .map(Number);
    const untilMidnight = 86_400_000 - ((h * 60 + m) * 60 + s) * 1000;
    const sinceMidnight = 86_400_000 - untilMidnight;
    if (untilMidnight > margin && sinceMidnight > 1000) return;
    await new Promise((done) => setTimeout(done, 1000));
  }
}

/** Axe violations as short strings, for `expect(...).toEqual([])`. */
export async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
}

/** How many pixels the page is wider than the window. Zero or less is a page that fits. */
export const horizontalOverflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** "Jan 1" for 2027-01-01: the short date the screens use. */
export const shortDate = (iso: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/**
 * Saves a contact (who holds a document) on a file. A live office has no screen for this yet, so a
 * follow-up can only be drafted when the saved office already has one. It is written the way the
 * app saves it, and the version moves on so every server reads it again.
 */
export async function seedContact(
  stack: LiveStack,
  fileId: string,
  key: "agent" | "hoa" | "lender" | "manager" | "buyer" | "payoffLender" | "titlePlant",
  contact: { name: string; email: string },
): Promise<void> {
  const [row] = await stack.database.query<{ data: Record<string, unknown> }>(
    "select data from workspace_snapshots where tenant_id = 'office'",
  );
  const data = row?.data as { ledger: { $entries: Array<[string, Record<string, unknown>]> } };
  const contacts = data.ledger.$entries.find(([name]) => name === "contacts")?.[1] ?? {};
  // The ledger keeps the order of keys, so an object with two files or more is stored as a list of
  // pairs under "$entries" (packages/workflows/src/snapshot-codec.ts); with fewer it is plain.
  const pairs = (contacts as { $entries?: Array<[string, object]> }).$entries;
  if (pairs === undefined) {
    contacts[fileId] = { ...(contacts[fileId] as object | undefined), [key]: contact };
  } else {
    const found = pairs.find(([id]) => id === fileId);
    if (found === undefined) pairs.push([fileId, { [key]: contact }]);
    else found[1] = { ...found[1], [key]: contact };
  }
  await stack.database.query(
    "update workspace_snapshots set data = $1::jsonb, version = version + 1 where tenant_id = 'office'",
    [JSON.stringify(data)],
  );
}

/** The saved drafts, straight from the database: what was really kept, not what a screen says. */
export async function savedDrafts(
  stack: LiveStack,
): Promise<Array<{ status: string; to: string; sentAt?: string }>> {
  const [row] = await stack.database.query<{
    drafts: Array<{ status: string; to: string; sentAt?: string }>;
  }>("select data->'drafts' as drafts from workspace_snapshots where tenant_id = 'office'");
  return row?.drafts ?? [];
}

/** Approval requests and audit entries about approvals, straight from the database. */
export async function savedApprovalTrail(
  stack: LiveStack,
): Promise<{ approvals: number; audited: number }> {
  const [row] = await stack.database.query<{
    approvals: unknown[];
    audit: Array<{ action: string }>;
  }>(
    "select data->'approvals' as approvals, data->'audit' as audit from workspace_snapshots where tenant_id = 'office'",
  );
  return {
    approvals: row?.approvals.length ?? 0,
    audited: (row?.audit ?? []).filter((event) => event.action.startsWith("approval.")).length,
  };
}
