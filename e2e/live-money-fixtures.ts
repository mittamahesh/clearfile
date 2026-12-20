import { createRequire } from "node:module";
import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
  type TestInfo,
} from "@playwright/test";
import { addDays } from "../packages/core/src/dates.ts";
import { AUTH_PASSWORD, type AuthPerson, emailOf, fillLogin } from "./auth-fixtures";
import { dayIn } from "./ops-fixtures";
import { E2E_DATABASE_URL, PEOPLE_URL } from "./people-fixtures";

/**
 * Helpers for e2e/live-money.spec.ts: the money release flow in a live workspace (port 3104, a
 * throwaway Postgres, sign-in on). Everything here is made up.
 *
 * A live workspace has no screen that adds a lender, a lender's phone number or payment
 * instructions (only a document read by the assistant can set instructions, and nothing sets the
 * lender), so these checks cannot start from the UI alone. `seedRelease` stands in for that missing
 * step: it writes the lender, the instructions and the payoff straight into the saved workspace,
 * in the exact document the app saves (docs/decisions/0014-live-workspace-persistence.md), on a
 * file that a person made on screen with "Type the details". Every step after that is real.
 */

/** The live copy of the app (port 3104) and the throwaway Postgres behind it. */
export const BASE_URL = PEOPLE_URL;
const DATABASE_URL = E2E_DATABASE_URL;

/** The three made-up people of the live copy (e2e/auth-fixtures.ts). */
export const NAMES: Record<AuthPerson, string> = {
  processor: "Pat Example",
  closer: "Cleo Example",
  manager: "Max Example",
};

/** A phone number kept on the made-up lender's record, in a different spelling than a person types. */
export const LENDER_PHONE = "555-010-0188";
/** The same number, typed the way a person types it. It is the number on file, and must read as such. */
export const LENDER_PHONE_TYPED = "(555) 010-0188";
export const OTHER_PHONE = "555-010-9999";

/** Made-up routing numbers. The first two pass the check digit; the last does not. */
export const ROUTING_OK = "135792461";
export const ROUTING_BAD = "123456789";

export const slugOf = (address: string): string =>
  address
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const stamp = Date.now().toString(36);
let counter = 0;
/** An address nobody used before in this run, whichever project (desktop or phone) is running. */
export const freshAddress = (label: string, testInfo: TestInfo): string => {
  counter += 1;
  return `${counter + 100} ${label} Row ${stamp}${testInfo.project.name === "phone" ? "p" : "d"}`;
};

/** A browser as one signed-in person, on the screen size of the project that is running. */
export async function personSession(
  browser: Browser,
  testInfo: TestInfo,
  role: AuthPerson,
  next = "/money",
): Promise<{ page: Page; context: BrowserContext }> {
  const { viewport, hasTouch } = testInfo.project.use;
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: viewport ?? { width: 1280, height: 900 },
    hasTouch: hasTouch ?? false,
  });
  const page = await context.newPage();
  await signInAs(page, emailOf(role), AUTH_PASSWORD, next);
  return { page, context };
}

export async function signInAs(page: Page, email: string, password: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, email, password);
  await expect(page).not.toHaveURL(/\/login/);
}

export type NewFile = { address: string; closingDate?: string };

/** Makes a file on screen with "Type the details" (no AI), as the signed-in person. Returns its id. */
export async function typeAFile(page: Page, file: NewFile): Promise<string> {
  await page.goto("/files/new");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Type the details" }).click();
  await page.getByLabel("Property address (required)").fill(file.address);
  await page.getByLabel("Buyer").fill("Bea Example");
  await page.getByLabel("Seller").fill("Sam Example");
  await page.getByLabel("Purchase price in whole dollars").fill("425000");
  if (file.closingDate !== undefined) await page.getByLabel("Closing date").fill(file.closingDate);
  await page.getByRole("button", { name: "Create the file" }).click();
  await page.waitForURL(/[?&]file=file-new-/);
  const id = new URL(page.url()).searchParams.get("file");
  if (id === null) throw new Error("The new file has no id in its address.");
  return id;
}

// ---- The saved workspace, read and written the way the app does ----

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = { [key: string]: Json };
type Client = {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
};

const ENTRIES = "$entries";

/** The ledger is saved as ordered [key, value] pairs (packages/workflows/src/snapshot-codec.ts). */
function decode(value: Json): Json {
  if (Array.isArray(value)) return value.map(decode);
  if (typeof value !== "object" || value === null) return value;
  const pairs = value[ENTRIES];
  const list = Array.isArray(pairs) ? (pairs as [string, Json][]) : Object.entries(value);
  return Object.fromEntries(list.map(([key, item]) => [key, decode(item)]));
}

function encode(value: Json): Json {
  if (Array.isArray(value)) return value.map(encode);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).map(([key, item]): [string, Json] => [key, encode(item)]);
  return entries.length < 2 ? Object.fromEntries(entries) : { [ENTRIES]: entries };
}

async function connect(): Promise<Client> {
  const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
  const { Client: Pg } = require("pg") as { Client: new (options: object) => Client };
  const client = new Pg({ connectionString: DATABASE_URL });
  await client.connect();
  return client;
}

/** Changes the saved workspace once, with the same compare-and-swap the app uses. */
async function changeWorkspace(change: (data: Obj, ledger: Obj) => void): Promise<void> {
  const client = await connect();
  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const { rows } = await client.query(
        "select version, data from workspace_snapshots where tenant_id = 'office'",
      );
      const row = rows[0];
      if (row === undefined) throw new Error("There is no saved workspace yet.");
      const data = (typeof row.data === "string" ? JSON.parse(row.data) : row.data) as Obj;
      const ledger = decode(data.ledger as Json) as Obj;
      change(data, ledger);
      data.ledger = encode(ledger);
      const saved = await client.query(
        `update workspace_snapshots set version = version + 1, data = $1::jsonb, updated_at = now()
          where tenant_id = 'office' and version = $2 returning version`,
        [JSON.stringify(data), row.version],
      );
      if (saved.rows.length === 1) return;
    }
    throw new Error("The saved workspace kept changing under the test.");
  } finally {
    await client.end();
  }
}

export type Wire = { routing: string; last4: string };

export type ReleaseSeed = {
  /** What a person verified by phone before, or null for a payee never verified. */
  verified: Wire | null;
  /** What the newest document or email asks us to pay, or null when nothing was read. */
  requested: Wire | null;
  /** True when `requested` arrived as a change that still waits for a phone check. */
  changePending: boolean;
  /** When the borrower got the Closing Disclosure, or null if not yet. */
  cdReceivedOn: string | null;
  /** Whether the payoff letter has been read (quoted figure, per diem, good-through date). */
  payoff: boolean;
};

export const VERIFIED_ON = "Nov 2, 2026";
/** The day the made-up demo story starts on. A live screen must never show it by mistake. */
export const DEMO_DAY = "Dec 17, 2026";

/**
 * The closing date every money check uses: far enough ahead (75 days) that no requirement is near
 * its due date, whatever day or hour the checks run, and counted from the calendar day the live
 * office is read in. The Closing Disclosure arrived 11 days before it and the payoff letter is
 * good through 3 days before it, so the three-business-day clock is met and the payoff needs three
 * days of per diem, on any day of the week. Nothing here is a calendar date that the real clock
 * can pass.
 */
export const CLOSING_DATE = dayIn("America/Chicago", 75);

export const HELD_WIRE: ReleaseSeed = {
  verified: { routing: ROUTING_OK, last4: "9082" },
  requested: { routing: ROUTING_OK, last4: "4417" },
  changePending: true,
  cdReceivedOn: addDays(CLOSING_DATE, -11),
  payoff: true,
};

/** The payoff letter's figures: whole cents that a floating point sum would get wrong. */
export const PAYOFF = {
  quoted: "$184,206.07",
  perDiem: "$31.07",
  goodThrough: addDays(CLOSING_DATE, -3),
};
/** $184,206.07 plus three days of $31.07 (closing is three days after good-through): 18420607 + 3 * 3107 cents. */
export const PAYOFF_TOTAL = "$184,299.28";

/** Fixed times in the past, so a screen can never be mistaken for one that shows today or the demo's day. */
const VERIFIED_AT = "2026-11-02T15:00:00.000Z";
const CHANGED_AT = "2026-11-20T10:00:00.000Z";
const READ_AT = "2026-11-25T09:00:00.000Z";

function payoffReading(fileId: string): Obj {
  const field = (key: string, value: string, quote: string): Obj => ({
    ai: { field: key, value, quote, page: 1, status: "accepted", candidates: [], reason: "" },
    value: { value, quote, page: 1, status: "accepted" },
  });
  return {
    documentId: `doc-payoff-${fileId}`,
    fileId,
    aiKind: "payoff-letter",
    readAt: READ_AT,
    fields: {
      payoff_amount: field("payoff_amount", PAYOFF.quoted, `Payoff amount: ${PAYOFF.quoted}`),
      per_diem: field("per_diem", PAYOFF.perDiem, `Per diem: ${PAYOFF.perDiem}`),
      good_through_date: field(
        "good_through_date",
        PAYOFF.goodThrough,
        `Good through ${PAYOFF.goodThrough}`,
      ),
    },
    reads: [],
  };
}

/** Gives a typed file a payoff lender (with a phone on file), payment instructions and a payoff. */
export async function seedRelease(fileId: string, seed: ReleaseSeed): Promise<void> {
  await changeWorkspace((data, ledger) => {
    const file = (data.files as Obj[]).find((f) => f.id === fileId);
    if (file === undefined) throw new Error(`The saved workspace has no file ${fileId}.`);
    file.parties = [
      ...(file.parties as Json[]),
      { role: "payoffLender", name: "Harbor Example Servicing", phone: LENDER_PHONE },
    ];
    const wire = (w: Wire): Obj => ({
      payeeName: "Harbor Example Servicing",
      routingNumber: w.routing,
      accountNumber: `****${w.last4}`,
    });
    (ledger.instructions as Obj)[fileId] = {
      verified: seed.verified === null ? null : { ...wire(seed.verified), verifiedAt: VERIFIED_AT },
      requested: seed.requested === null ? null : wire(seed.requested),
      changePending: seed.changePending,
      changedAt: seed.changePending ? CHANGED_AT : null,
      callBack: null,
      releaseApprovalId: null,
    };
    const facts = (ledger.facts as Obj)[fileId] as Obj | undefined;
    if (facts === undefined) throw new Error(`The saved workspace has no facts for ${fileId}.`);
    facts.cdReceivedOn = seed.cdReceivedOn;
    if (seed.payoff) {
      const reading = payoffReading(fileId);
      (ledger.readings as Obj)[reading.documentId as string] = reading;
    }
  });
}

/** What happens when a lender's email (or a new letter) asks to change the account after a phone check. */
export async function wireChangeArrives(fileId: string, to: Wire): Promise<void> {
  await changeWorkspace((_, ledger) => {
    const state = (ledger.instructions as Obj)[fileId] as Obj | undefined;
    if (state === undefined)
      throw new Error(`The saved workspace has no instructions for ${fileId}.`);
    state.requested = {
      payeeName: "Harbor Example Servicing",
      routingNumber: to.routing,
      accountNumber: `****${to.last4}`,
    };
    state.changePending = true;
    state.changedAt = new Date().toISOString();
  });
}

// ---- Screen helpers shared by the money specs ----

/** The card with the seven checks. */
export const checksCard = (page: Page) =>
  page.getByRole("region", { name: "Before any money moves" });

/** The red or amber answer under a form that did not go through. */
export const refusal = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });

/** Opens one release on the money screen, by its address. */
export async function openRelease(page: Page, address: string): Promise<void> {
  await page.goto(`/money?file=${slugOf(address)}`);
  await expect(page.getByRole("heading", { level: 2, name: address })).toBeVisible();
}

/** Presses a button that the page has switched off, to prove the server refuses it too. */
export async function forcePress(page: Page, name: string | RegExp): Promise<void> {
  const button = page.getByRole("button", { name });
  await expect(button).toBeDisabled();
  await button.evaluate((node) => {
    (node as HTMLButtonElement).disabled = false;
  });
  await button.click();
}

/** The page's visible text, for checks that a figure or a date is (or is not) on the screen. */
export const mainText = (page: Page): Promise<string> => page.locator("main").innerText();
