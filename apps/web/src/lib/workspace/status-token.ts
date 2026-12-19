import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { addDays, can, isUnknownClosing, type User } from "@clearfile/core";
import type { WorkflowContext } from "@clearfile/workflows";
import { todayLocal } from "./basics";

/**
 * A client status link is `file-id.expiry.signature`. The signature covers the file id and the
 * expiry, so a link cannot be pointed at another file or kept alive. It opens one file, read-only,
 * through that file's client link user. The secret comes from `CLEARFILE_LINK_SECRET`. When it is
 * not set, a random secret is made once per server process, so no secret is ever written in the
 * code and links from one run stop working after a restart.
 */
const FALLBACK = Symbol.for("clearfile.link-secret");
type Holder = { [FALLBACK]?: string };

/** One random secret per process, held on globalThis so every route bundle shares it. */
function processSecret(): string {
  const holder = globalThis as Holder;
  holder[FALLBACK] ??= randomBytes(32).toString("base64url");
  return holder[FALLBACK];
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url").slice(0, 24);
}

function secretFrom(env: Record<string, string | undefined>): string {
  const configured = env.CLEARFILE_LINK_SECRET;
  return configured !== undefined && configured !== "" ? configured : processSecret();
}

/** Links last 30 days past the closing date, or 30 days from today while it is not set yet. */
export function expiryFor(closingDate: string): string {
  return addDays(isUnknownClosing(closingDate) ? todayLocal() : closingDate, 30);
}

export function makeStatusToken(
  fileId: string,
  closingDate: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const payload = `${fileId}.${expiryFor(closingDate)}`;
  return `${payload}.${sign(payload, secretFrom(env))}`;
}

export type TokenCheck = { ok: true; fileId: string } | { ok: false };

export function checkStatusToken(
  token: string,
  today: string = todayLocal(),
  env: Record<string, string | undefined> = process.env,
): TokenCheck {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false };
  const [fileId = "", expiry = "", signature = ""] = parts;
  const expected = Buffer.from(sign(`${fileId}.${expiry}`, secretFrom(env)));
  const given = Buffer.from(signature);
  const same = expected.length === given.length && timingSafeEqual(expected, given);
  return same && /^\d{4}-\d{2}-\d{2}$/.test(expiry) && expiry >= today
    ? { ok: true, fileId }
    : { ok: false };
}

/** The read-only user behind a file's link. Created on first use, one per file. */
export function clientUserFor(ctx: WorkflowContext, fileId: string): User | undefined {
  const file = ctx.store.files.get(ctx.tenantId, fileId);
  if (file === undefined) return undefined;
  const existing = ctx.store.users
    .list(ctx.tenantId)
    .find((user) => user.role === "client" && user.fileId === fileId);
  if (existing !== undefined) return existing;
  const buyer = file.parties.find((p) => p.role === "buyer")?.name ?? "Buyer";
  const created: User = {
    id: `user-client-${fileId}`,
    tenantId: ctx.tenantId,
    name: `${buyer} (client link)`,
    role: "client",
    fileId,
  };
  ctx.store.users.put(ctx.tenantId, created);
  return created;
}

/** The file a token opens, or null for anything that should look like a dead link. */
export function fileForToken(
  ctx: WorkflowContext,
  token: string,
  today: string = todayLocal(),
  env: Record<string, string | undefined> = process.env,
): string | null {
  const checked = checkStatusToken(token, today, env);
  if (!checked.ok) return null;
  const client = clientUserFor(ctx, checked.fileId);
  return client !== undefined &&
    can(client, "status:read", { tenantId: ctx.tenantId, fileId: checked.fileId })
    ? checked.fileId
    : null;
}
