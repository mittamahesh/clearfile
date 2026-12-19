import type { Page } from "@playwright/test";
import { containsText } from "./checks.ts";
import type { Expected } from "./synthetic.ts";

/** What one row of the review screen says about one value. */
export type Reading = {
  display: string;
  accepted: boolean;
  chip: string;
  quote: string | null;
  page: number | null;
};

const AI_WAIT_MS = 4 * 60_000;

/**
 * Waits for the real AI read to finish. A good or a safely failed read lands on the new file's
 * review screen; a refused document stays on the form with an alert. Returns the alert text when
 * the read was turned away, or null when the review screen is up.
 */
export async function waitForRead(page: Page): Promise<string | null> {
  const review = page.locator("#intake-review");
  const turnedAway = page.getByRole("alert").filter({ hasText: "We could not read that" });
  await review.or(turnedAway).first().waitFor({ timeout: AI_WAIT_MS });
  if (await review.isVisible()) return null;
  return (await turnedAway.innerText()).replace(/\s+/g, " ");
}

/** Reads one value from the review screen: what it shows, whether it was accepted, its quote. */
export async function readField(page: Page, label: string): Promise<Reading | null> {
  const row = page
    .locator("#intake-review li")
    .filter({ has: page.getByText(label, { exact: true }) })
    .first();
  if ((await row.count()) === 0) return null;
  const button = row.locator("button").first();
  const spans = button.locator("> span");
  const display = (await spans.nth(1).innerText()).trim();
  const chip = (await spans.nth(2).innerText()).trim();
  const accepted = chip === "Accepted";
  if (!accepted) return { display, accepted, chip, quote: null, page: null };
  await button.click();
  const block = row.locator("blockquote").first();
  await block.waitFor({ timeout: 10_000 });
  const quote = await block.evaluate((el) => (el.firstChild?.textContent ?? "").trim());
  const footer = await block.locator("footer").innerText();
  const found = /Page (\d+)/.exec(footer);
  return { display, accepted, chip, quote, page: found ? Number(found[1]) : null };
}

export type FieldVerdict = { step: string; pass: boolean; reason: string };

/** The PASS or FAIL for one value: right value, accepted, and a quote that is in the source. */
export function judge(
  prefix: string,
  want: Expected,
  got: Reading | null,
  source: string,
): FieldVerdict {
  const step = `${prefix}: ${want.label}`;
  if (got === null) return { step, pass: false, reason: "the review screen has no row for it" };
  if (!got.accepted) {
    return { step, pass: false, reason: `not accepted (${got.chip}), shows "${got.display}"` };
  }
  if (!want.matches(got.display)) {
    return { step, pass: false, reason: `expected ${want.shows}, got "${got.display}"` };
  }
  if (got.quote === null || got.quote === "" || got.page === null) {
    return { step, pass: false, reason: "value has no quote and page" };
  }
  if (!containsText(source, got.quote)) {
    return { step, pass: false, reason: `quote is not in the document: "${got.quote}"` };
  }
  return { step, pass: true, reason: `${got.display}, quote on page ${got.page}` };
}
