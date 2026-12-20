import { expect, type Page } from "@playwright/test";
import { decodeLedger } from "../packages/workflows/src/snapshot-codec.ts";
import type { AuthPerson } from "./auth-fixtures";
import type { LiveStack } from "./live-stack";
import {
  CLOSING_WITH_ONE_LATE_DOCUMENT,
  seedContact,
  signInOn,
  startTypedFile,
  typeFile,
  viewerDay,
} from "./ops-fixtures";

/** Steps shared by the live-office mail checks (e2e/live-ops-mail-*.spec.ts). All made up. */

/** What the app is set up with to send through the scripted stand-in provider. */
export function mailEnv(
  fakeUrl: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    MAIL_PROVIDER: "resend",
    MAIL_API_KEY: "made-up-key-for-tests",
    MAIL_FROM: "Example Office <orders@example.test>",
    MAIL_BASE_URL: fakeUrl,
    ...extra,
  };
}

export type SavedMail = {
  draftId: string;
  state: string;
  providerId?: string;
  reason?: string;
  attempts: number;
  idempotencyKey?: string;
  approvedBy: string;
};

/** The saved mail records, straight from the database (what was really kept, not what a screen says). */
export async function savedMail(stack: LiveStack): Promise<SavedMail[]> {
  const [row] = await stack.database.query<{ ledger: unknown }>(
    "select data->'ledger' as ledger from workspace_snapshots where tenant_id = 'office'",
  );
  const ledger = decodeLedger(row?.ledger) as { mail?: Record<string, SavedMail> };
  return Object.values(ledger.mail ?? {});
}

/** The saved audit actions that start with "mail.", in order. */
export async function savedMailAudit(stack: LiveStack): Promise<string[]> {
  const [row] = await stack.database.query<{ audit: Array<{ action: string }> }>(
    "select data->'audit' as audit from workspace_snapshots where tenant_id = 'office'",
  );
  return (row?.audit ?? []).map((e) => e.action).filter((a) => a.startsWith("mail."));
}

/**
 * A new file with a late document, a saved person to write to and a drafted follow-up, made the way
 * a person would (the processor types the file, runs chasing). Returns the file's id.
 */
export async function chasedFile(
  page: Page,
  stack: LiveStack,
  address: string,
  contact: { name: string; email: string },
): Promise<string> {
  await signInOn(page, stack, "processor");
  const fileId = await typeFile(page, stack, {
    address,
    buyer: "Gus Buyer",
    seller: "Hal Seller",
    closingDate: await viewerDay(page, CLOSING_WITH_ONE_LATE_DOCUMENT),
  });
  await startTypedFile(page, fileId);
  await seedContact(stack, fileId, "agent", contact);
  await page.goto(`${stack.url}/files/${fileId}`);
  await page.getByRole("button", { name: "Run chasing now" }).click();
  await expect(page.getByText(/Drafted 1 follow-up/)).toBeVisible();
  return fileId;
}

/** Signs in as someone else on the same browser: the first person is signed out first. */
export async function signInAs(
  page: Page,
  stack: LiveStack,
  role: AuthPerson,
  next: string,
): Promise<void> {
  await page.context().clearCookies();
  await signInOn(page, stack, role, next);
}
